// The native face of the Spider-Paint editor, appended to window.c by build.mjs. Node runs the editor
// (editor/native.mjs) and sends whole frames; this side owns the window, the GPU and the glyphs.
// One frame: Frame, then mesh patches (place, length, 32 B/vertex), spans (36 B), edges (12 B), glyph orders (16 B), batches (20 B), HUD (20 B/vertex).
#ifdef __APPLE__
#define shadow mac_shadow // (a name of MacTypes.h too)
#include <CoreText/CoreText.h>
#include <CoreGraphics/CoreGraphics.h>
#undef shadow

typedef struct {
    int32_t mesh,patches,edges,glyphs,batches,hud,flags,cursor;
    float eye[3],right[3],up[3],forward[3],lens[2],stage[4],ground,light,near_z,sky[4];
    int32_t spans;
} Frame;
typedef struct { int32_t first,count,clear; float lo[3],hi[3]; } Span;
enum { UNLIT=1,EDGES=2,QUIT=4,CAPTURE=8,IDLE=32,ASK=64 };
enum { ATLAS=2048,CELL=64 };

static const char *paint_vs="#version 330 core\n"
    "layout(location=0)in vec2 p;layout(location=1)in vec2 t;layout(location=2)in vec4 color;"
    "uniform vec2 size;out vec4 c;out vec2 uv;"
    "void main(){gl_Position=vec4(p.x/size.x*2.-1.,1.-p.y/size.y*2.,0,1);c=color;uv=t;}";
static const char *paint_fs="#version 330 core\n"
    "in vec4 c;in vec2 uv;uniform sampler2D glyphs;out vec4 pixel;"
    "void main(){pixel=vec4(c.rgb,uv.x<0.?c.a:c.a*texture(glyphs,uv).r);}";
static const char *edge_vs="#version 330 core\n"
    "layout(location=0)in vec3 p;uniform vec3 eye;uniform mat3 basis;uniform vec2 lens,slab;"
    "void main(){vec3 v=transpose(basis)*(p-eye);gl_Position=vec4(v.xy/lens,slab.x*v.z-slab.y*1.0015,v.z);}";
static const char *edge_fs="#version 330 core\n"
    "out vec4 pixel;void main(){pixel=vec4(.07,.07,.065,.85);}";

static void glyph(const int32_t *g){
    // slot, code point, size in pixels, weight (400 .. 700): one cell of the atlas
    static uint8_t cellbuf[CELL*CELL];
    memset(cellbuf,0,sizeof cellbuf);
    CGFloat weight=g[3]>=700?.4:g[3]>=600?.3:g[3]>=500?.23:0;
    CFStringRef family=CFSTR("SF Mono"),keys[]={kCTFontWeightTrait};
    CFNumberRef w=CFNumberCreate(NULL,kCFNumberCGFloatType,&weight);
    const void *vals[]={w};
    CFDictionaryRef traits=CFDictionaryCreate(NULL,(const void**)keys,vals,1,&kCFTypeDictionaryKeyCallBacks,&kCFTypeDictionaryValueCallBacks);
    CTFontRef ui=CTFontCreateUIFontForLanguage(kCTFontUIFontUserFixedPitch,g[2],NULL);
    const void *ak[]={kCTFontFamilyNameAttribute,kCTFontTraitsAttribute};
    CFStringRef name=CTFontCopyFamilyName(ui);
    CTFontDescriptorRef probe=CTFontDescriptorCreateWithNameAndSize(CFSTR(".AppleSystemUIFontMonospaced-Regular"),g[2]);
    CTFontRef sys=CTFontCreateWithFontDescriptor(probe,g[2],NULL);
    CFStringRef sysname=CTFontCopyFamilyName(sys);
    const void *av[]={CFStringHasPrefix(sysname,CFSTR(".AppleSystemUIFontMonospaced"))?sysname:name?name:family,traits};
    CFDictionaryRef attrs=CFDictionaryCreate(NULL,ak,av,2,&kCFTypeDictionaryKeyCallBacks,&kCFTypeDictionaryValueCallBacks);
    CTFontDescriptorRef desc=CTFontDescriptorCreateWithAttributes(attrs);
    CTFontRef font=CTFontCreateWithFontDescriptor(desc,g[2],NULL);
    UniChar u[2];CGGlyph out[2]={0,0};int n=1;
    if(g[1]>0xffff){u[0]=0xd800+((g[1]-0x10000)>>10);u[1]=0xdc00+((g[1]-0x10000)&1023);n=2;}else u[0]=g[1];
    CTFontRef use=font;
    if(!CTFontGetGlyphsForCharacters(font,u,out,n)){
        CFStringRef s=CFStringCreateWithCharacters(NULL,u,n);
        use=CTFontCreateForString(font,s,CFRangeMake(0,n));
        CFRelease(s);
        CTFontGetGlyphsForCharacters(use,u,out,n);
    }
    CGContextRef ctx=CGBitmapContextCreate(cellbuf,CELL,CELL,8,CELL,NULL,kCGImageAlphaOnly);
    CGContextSetGrayFillColor(ctx,1,1);
    CGPoint at={8,20};
    CTFontDrawGlyphs(use,out,&at,1,ctx);
    CGContextRelease(ctx);
    glPixelStorei(GL_UNPACK_ALIGNMENT,1);
    int slot=g[0]&1023;
    glTexSubImage2D(GL_TEXTURE_2D,0,(slot%32)*CELL,(slot/32)*CELL,CELL,CELL,GL_RED,GL_UNSIGNED_BYTE,cellbuf);
    if(use!=font)CFRelease(use);
    CFRelease(font);CFRelease(desc);CFRelease(attrs);CFRelease(sysname);CFRelease(sys);CFRelease(probe);
    if(name)CFRelease(name);
    CFRelease(ui);CFRelease(traits);CFRelease(w);
}

static int modifiers(void){
    SDL_Keymod m=SDL_GetModState();
    return !!(m&KMOD_SHIFT)|!!(m&KMOD_CTRL)<<1|!!(m&KMOD_ALT)<<2|!!(m&KMOD_GUI)<<3;
}

// The picture without the HUD, bottom row first, for a PNG: "width height\n" and RGB.
static void capture(void){
    const char *path=getenv("BLOO3D_CAPTURE");
    uint8_t *rgb=malloc((size_t)width*height*3);
    FILE *f=path&&rgb&&!br_capture(rgb,(size_t)width*height*3)?fopen(path,"wb"):NULL;
    if(f){fprintf(f,"%d %d\n",width,height);fwrite(rgb,1,(size_t)width*height*3,f);fclose(f);}
    free(rgb);
}

static void camera_uniforms(GLuint p,const Frame *f){
    float basis[9];
    memcpy(basis,f->right,12);memcpy(basis+3,f->up,12);memcpy(basis+6,f->forward,12);
    const float spin[]={1,0,0,0,1,0,0,0,1};
    glUseProgram(p);
    glUniformMatrix3fv(glGetUniformLocation(p,"spin"),1,GL_FALSE,spin);
    glUniformMatrix3fv(glGetUniformLocation(p,"basis"),1,GL_FALSE,basis);
    glUniform3fv(glGetUniformLocation(p,"eye"),1,f->eye);
    glUniform2fv(glGetUniformLocation(p,"lens"),1,f->lens);
    glUniform4fv(glGetUniformLocation(p,"sky"),1,f->sky);
    glUniform1f(glGetUniformLocation(p,"ground"),f->ground);
    glUniform1f(glGetUniformLocation(p,"finish"),0);
    glUniform1f(glGetUniformLocation(p,"exposure"),f->light);
    glUniform1i(glGetUniformLocation(p,"hosted"),1);
    glUniform1i(glGetUniformLocation(p,"unlit"),!!(f->flags&UNLIT));
    glUniform3f(glGetUniformLocation(p,"tint"),1,1,1);
}

// What is drawn: all spans, and room for the runs of one draw call.
typedef struct { Span *all; float (*depth)[2]; GLint *first; GLsizei *length; int n; } Scene;
// How near and far every span is, far < 0 when it is out of the picture (reflected: mirrored in the floor).
static void visible(const Frame *f,Scene *s,int reflected,float *near,float *far){
    float plane[4][3];
    for(int i=0;i<3;i++){
        plane[0][i]=f->lens[0]*f->forward[i]-f->right[i];plane[1][i]=f->lens[0]*f->forward[i]+f->right[i];
        plane[2][i]=f->lens[1]*f->forward[i]-f->up[i];plane[3][i]=f->lens[1]*f->forward[i]+f->up[i];
    }
    *near=INFINITY;*far=0;
    for(int k=0;k<s->n;k++){
        const Span *b=s->all+k;
        float lo[3],hi[3],z0=0,z1=0;
        memcpy(lo,b->lo,12);memcpy(hi,b->hi,12);
        if(reflected){lo[1]=2*f->ground-b->hi[1];hi[1]=2*f->ground-b->lo[1];}
        for(int i=0;i<3;i++){
            float a=f->forward[i]*(lo[i]-f->eye[i]),c=f->forward[i]*(hi[i]-f->eye[i]);
            z0+=fminf(a,c);z1+=fmaxf(a,c);
        }
        int in=z1>0;
        for(int p=0;p<4&&in;p++){
            float reach=0;
            for(int i=0;i<3;i++)reach+=plane[p][i]*((plane[p][i]>0?hi[i]:lo[i])-f->eye[i]);
            in=reach>=-1e-6f;
        }
        s->depth[k][0]=z0;s->depth[k][1]=in?z1:-1;
        if(in){*near=fminf(*near,z0);*far=fmaxf(*far,z1);}
    }
}
static void draw_spans(Scene *s,int clear,float near,float far){
    int runs=0;
    for(int k=0;k<s->n;k++){
        const Span *b=s->all+k;
        if(b->clear!=clear||s->depth[k][1]<near||s->depth[k][0]>far)continue;
        if(runs&&s->first[runs-1]+s->length[runs-1]==b->first)s->length[runs-1]+=b->count;
        else{s->first[runs]=b->first;s->length[runs++]=b->count;}
    }
    if(runs)glMultiDrawArrays(GL_TRIANGLES,s->first,s->length,runs);
}
// Far to near in slabs whose ends are at most 300 times apart: the depth buffer is exact enough in each, from a hand's
// breadth to a kilometre, and no shader writes depth (that would make the GPU shade every hidden pixel).
static void draw_scene(const Frame *f,Scene *s,int reflected,GLuint line,GLuint line_layout,int lines){
    float near,far;
    visible(f,s,reflected,&near,&far);
    if(!(far>0))return;
    near=fmaxf(near,f->near_z);far=fmaxf(far*1.001f,near*2);
    glEnable(GL_DEPTH_TEST);
    for(int first=1;first||far>near;first=0){
        float front=far/near<400?near:far/300,n=front*.9999f,z=far*1.0001f;
        float slab[2]={(z+n)/(z-n),2*z*n/(z-n)};
        if(!first)glClear(GL_DEPTH_BUFFER_BIT);
        glBindVertexArray(vao);
        glUseProgram(model);
        glUniform1i(glGetUniformLocation(model,"mirror"),reflected);
        glUniform2fv(glGetUniformLocation(model,"slab"),1,slab);
        draw_spans(s,0,front,far);
        glEnable(GL_BLEND);glDepthMask(GL_FALSE);
        draw_spans(s,1,front,far);
        glDepthMask(GL_TRUE);
        if(lines){
            glBindVertexArray(line_layout);glUseProgram(line);
            glUniform2fv(glGetUniformLocation(line,"slab"),1,slab);
            glDrawArrays(GL_LINES,0,lines);
        }
        glDisable(GL_BLEND);
        far=front;
        if(front==near)break;
    }
    glDisable(GL_DEPTH_TEST);
}
// The 3D picture without the HUD: kept, so a frame that changes only the HUD does not draw the scene again.
typedef struct { GLuint smooth,color,depth,fbo,texture; int w,h; } Picture;
static int picture(Picture *p,int w,int h){
    if(p->w==w&&p->h==h)return 1;
    if(!p->fbo){
        glGenFramebuffers(1,&p->smooth);glGenRenderbuffers(1,&p->color);glGenRenderbuffers(1,&p->depth);
        glGenFramebuffers(1,&p->fbo);glGenTextures(1,&p->texture);
    }
    glBindRenderbuffer(GL_RENDERBUFFER,p->color);glRenderbufferStorageMultisample(GL_RENDERBUFFER,4,GL_RGBA8,w,h);
    glBindRenderbuffer(GL_RENDERBUFFER,p->depth);glRenderbufferStorageMultisample(GL_RENDERBUFFER,4,GL_DEPTH_COMPONENT24,w,h);
    glBindFramebuffer(GL_FRAMEBUFFER,p->smooth);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_RENDERBUFFER,p->color);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_RENDERBUFFER,p->depth);
    int ok=glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE;
    glActiveTexture(GL_TEXTURE3);glBindTexture(GL_TEXTURE_2D,p->texture);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA8,w,h,0,GL_RGBA,GL_UNSIGNED_BYTE,NULL);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_NEAREST);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_NEAREST);
    glBindFramebuffer(GL_FRAMEBUFFER,p->fbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,p->texture,0);
    ok=ok&&glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE;
    p->w=w;p->h=h;
    return ok;
}

int32_t br_paint(void){
    hosted=1;
    if(br_open(NULL,0,0,getenv("BLOO3D_HIDDEN")!=NULL))return 1;
    SDL_SetWindowTitle(window,"Bloo3D-Ray");
    GLuint ui=program(paint_vs,paint_fs),line=program(edge_vs,edge_fs),
        copy=program("#version 330 core\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}",
            "#version 330 core\nuniform sampler2D kept;out vec4 pixel;void main(){pixel=texelFetch(kept,ivec2(gl_FragCoord.xy),0);}"),layouts[2],bufs[2],atlas;
    if(!ui||!line||!copy){br_close();return 1;}
    glGenVertexArrays(2,layouts);glGenBuffers(2,bufs);
    glBindVertexArray(layouts[0]);glBindBuffer(GL_ARRAY_BUFFER,bufs[0]);
    glEnableVertexAttribArray(0);glVertexAttribPointer(0,2,GL_FLOAT,0,20,0);
    glEnableVertexAttribArray(1);glVertexAttribPointer(1,2,GL_FLOAT,0,20,(void*)8);
    glEnableVertexAttribArray(2);glVertexAttribPointer(2,4,GL_UNSIGNED_BYTE,1,20,(void*)16);
    glBindVertexArray(layouts[1]);glBindBuffer(GL_ARRAY_BUFFER,bufs[1]);
    glEnableVertexAttribArray(0);glVertexAttribPointer(0,3,GL_FLOAT,0,12,0);
    glGenTextures(1,&atlas);glBindTexture(GL_TEXTURE_2D,atlas);
    glTexImage2D(GL_TEXTURE_2D,0,GL_R8,ATLAS,ATLAS,0,GL_RED,GL_UNSIGNED_BYTE,NULL);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
    glEnable(GL_MULTISAMPLE);
    SDL_StartTextInput();
    SDL_Cursor *cursors[]={SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_ARROW),SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_HAND),
        SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_CROSSHAIR),SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_IBEAM)};
    int status=1,edge_count=0,shown=0,captured=0;
    Scene scene={0};int room=0,changed=1,still=0;
    Frame last={0};Picture kept={0};int was[2]={0,0};
    int32_t orders[4*1024],batch[5*512];
    const int timing=getenv("BLOO3D_TIMING")!=NULL;
    for(;;){
        int w,h,dw,dh;
        SDL_GetWindowSize(window,&w,&h);
        SDL_GL_GetDrawableSize(window,&dw,&dh);
        printf("[%d,%d,%g",w,h,w>0?dw/(double)w:1);
        if(captured){printf(",[9]");captured=0;}
        SDL_Event e;
        while(SDL_PollEvent(&e)){
            if(e.type==SDL_QUIT||(e.type==SDL_WINDOWEVENT&&e.window.event==SDL_WINDOWEVENT_CLOSE)){printf(",[11]");continue;}
            switch(e.type){
            case SDL_MOUSEMOTION:printf(",[1,%d,%d,%d,%d]",e.motion.x,e.motion.y,modifiers(),e.motion.state);break;
            case SDL_MOUSEBUTTONDOWN:case SDL_MOUSEBUTTONUP:
                printf(",[%d,%d,%d,%d,%d,%d]",e.type==SDL_MOUSEBUTTONDOWN?2:3,e.button.x,e.button.y,modifiers(),e.button.button,e.button.clicks);break;
            case SDL_MOUSEWHEEL:
                printf(",[4,%g,%g,%d]",e.wheel.preciseX,e.wheel.preciseY,modifiers());break;
            case SDL_KEYDOWN:case SDL_KEYUP:
                printf(",[%d,%d,%d,%d,%d]",e.type==SDL_KEYDOWN?5:6,e.key.keysym.sym,e.key.keysym.scancode,modifiers(),e.key.repeat);break;
            case SDL_TEXTINPUT:
                printf(",[7");
                for(unsigned char *s=(unsigned char*)e.text.text;*s;s++)printf(",%d",*s);
                printf("]");break;
            case SDL_DROPFILE:
                printf(",[10");
                for(unsigned char *s=(unsigned char*)e.drop.file;*s;s++)printf(",%d",*s);
                printf("]");SDL_free(e.drop.file);break;
            case SDL_WINDOWEVENT:if(e.window.event==SDL_WINDOWEVENT_FOCUS_LOST)printf(",[8]");break;
            }
        }
        puts("]");fflush(stdout);
        Frame f;
        if(fread(&f,sizeof f,1,stdin)!=1){if(SDL_QuitRequested())status=0;break;} // (a signal to stop ends the read)
        if(f.flags&QUIT){status=0;break;}
        if(f.flags&ASK){
            const SDL_MessageBoxButtonData buttons[]={{SDL_MESSAGEBOX_BUTTON_RETURNKEY_DEFAULT|SDL_MESSAGEBOX_BUTTON_ESCAPEKEY_DEFAULT,0,"Cancel"},{0,1,"Close without saving"}};
            const SDL_MessageBoxData box={SDL_MESSAGEBOX_WARNING,window,"Close without saving?","The changes since the last /save will be lost.",2,buttons,NULL};
            int pressed=0;
            if(SDL_ShowMessageBox(&box,&pressed)==0&&pressed==1){status=0;break;}
        }
        const int32_t top=1024*1024*1024;
        if(f.mesh< -1||f.mesh>top||f.patches<0||f.patches>1<<24||f.spans< -1||f.spans>1<<24||f.edges< -1||f.edges>top||(f.edges>0&&f.edges%24)||
           f.glyphs<0||f.glyphs>(int)sizeof orders||f.glyphs%16||f.batches<0||f.batches>(int)sizeof batch||f.batches%20||
           f.hud<0||f.hud>64*1024*1024||f.hud%60)break;
        glBindBuffer(GL_ARRAY_BUFFER,vbo);
        if(f.mesh>=0){room=f.mesh;glBufferData(GL_ARRAY_BUFFER,room,NULL,GL_DYNAMIC_DRAW);}
        int bad=0;
        for(int i=0;i<f.patches&&!bad;i++){
            int32_t at[2];
            void *data=NULL;
            bad=fread(at,8,1,stdin)!=1||at[0]<0||at[1]<=0||at[0]%32||at[1]%96||at[0]>room-at[1]||!(data=malloc(at[1]))||fread(data,at[1],1,stdin)!=1;
            if(!bad)glBufferSubData(GL_ARRAY_BUFFER,at[0],at[1],data);
            free(data);
        }
        if(bad)break;
        if(f.spans>=0){
            const int n=f.spans;
            free(scene.all);free(scene.depth);free(scene.first);free(scene.length);
            scene.all=malloc(sizeof(Span)*(n+1));scene.depth=malloc(sizeof(float)*2*(n+1));
            scene.first=malloc(sizeof(GLint)*(n+1));scene.length=malloc(sizeof(GLsizei)*(n+1));
            if(!scene.all||!scene.depth||!scene.first||!scene.length||(n&&fread(scene.all,sizeof(Span),n,stdin)!=(size_t)n))break;
            scene.n=n;
            for(int i=0;i<n;i++)if(scene.all[i].first<0||scene.all[i].count<=0||scene.all[i].count%3||scene.all[i].first>room/32-scene.all[i].count)bad=1;
            if(bad)break;
        }
        if(f.mesh>=0||f.patches||f.spans>=0)changed=1;
        if(f.edges>=0){if(f.edges&&!upload(bufs[1],f.edges))break;edge_count=f.edges/12;changed=1;}
        if(f.glyphs&&fread(orders,f.glyphs,1,stdin)!=1)break;
        glActiveTexture(GL_TEXTURE2);glBindTexture(GL_TEXTURE_2D,atlas);
        for(int i=0;i<f.glyphs/16;i++)glyph(orders+i*4);
        if(f.batches&&fread(batch,f.batches,1,stdin)!=1)break;
        if(f.hud&&!upload(bufs[0],f.hud))break;
        if(f.cursor!=shown&&f.cursor>=0&&f.cursor<4){shown=f.cursor;SDL_SetCursor(cursors[shown]);}
        if(dw<=0||dh<=0||w<=0){SDL_Delay(30);continue;}
        width=dw;height=dh;
        float k=dw/(float)w;
        const int look=UNLIT|EDGES;
        // An unchanged scene from an unchanged place is the picture it was: once it stands still it is kept.
        if(changed||was[0]!=dw||was[1]!=dh||(last.flags&look)!=(f.flags&look)||memcmp(last.eye,f.eye,offsetof(Frame,spans)-offsetof(Frame,eye)))still=0;
        else still++;
        if(still<2){
            glBindVertexArray(vao);
            camera_uniforms(shadow,&f);camera_uniforms(model,&f);camera_uniforms(backdrop,&f);camera_uniforms(line,&f);
            if(changed||last.ground!=f.ground){
                for(int i=0;i<scene.n;i++)scene.depth[i][0]=scene.depth[i][1]=1;
                begin(&shadow_map);
                glUseProgram(shadow);
                if(scene.n)draw_spans(&scene,0,0,2);
                glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,shadow_map.texture);glGenerateMipmap(GL_TEXTURE_2D);
            }
            glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,shadow_map.texture);
            if(!still){
                begin(&mirror);
                if(f.eye[1]>f.ground&&f.sky[3]==0)draw_scene(&f,&scene,1,0,0,0);
            }
            if(still&&!picture(&kept,dw,dh)){fprintf(stderr,"No room for a %dx%d picture\n",dw,dh);break;}
            begin(NULL);
            if(still){glBindFramebuffer(GL_FRAMEBUFFER,kept.smooth);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);}
            glViewport(f.stage[0]*k,dh-(f.stage[1]+f.stage[3])*k,f.stage[2]*k,f.stage[3]*k);
            glBindVertexArray(vao);glUseProgram(backdrop);
            glActiveTexture(GL_TEXTURE1);glBindTexture(GL_TEXTURE_2D,mirror.texture);
            glUniform1i(glGetUniformLocation(backdrop,"shade"),0);
            glUniform1i(glGetUniformLocation(backdrop,"reflection"),1);
            glDrawArrays(GL_TRIANGLES,0,3);
            draw_scene(&f,&scene,0,line,layouts[1],f.flags&EDGES?edge_count:0);
            if(still){
                glBindFramebuffer(GL_READ_FRAMEBUFFER,kept.smooth);glBindFramebuffer(GL_DRAW_FRAMEBUFFER,kept.fbo);
                glBlitFramebuffer(0,0,dw,dh,0,0,dw,dh,GL_COLOR_BUFFER_BIT,GL_NEAREST);
            }
            last=f;was[0]=dw;was[1]=dh;changed=0;
        }
        if(still){
            begin(NULL);
            glBindVertexArray(vao);glUseProgram(copy);
            glActiveTexture(GL_TEXTURE3);glBindTexture(GL_TEXTURE_2D,kept.texture);
            glUniform1i(glGetUniformLocation(copy,"kept"),3);
            glDrawArrays(GL_TRIANGLES,0,3);
        }
        glViewport(0,0,dw,dh);
        if(f.flags&CAPTURE){capture();captured=1;}
        if(f.hud){
            glBindVertexArray(layouts[0]);glUseProgram(ui);
            glUniform2f(glGetUniformLocation(ui,"size"),w,h);
            glUniform1i(glGetUniformLocation(ui,"glyphs"),2);
            glEnable(GL_BLEND);glEnable(GL_SCISSOR_TEST);
            int first=0;
            for(int i=0;i<f.batches/20;i++){
                int32_t *b=batch+i*5;
                if(b[4]<0||first+b[4]>f.hud/20)break;
                glScissor(b[0]*k,dh-(b[1]+b[3])*k,fmaxf(0,b[2]*k),fmaxf(0,b[3]*k));
                glDrawArrays(GL_TRIANGLES,first,b[4]);
                first+=b[4];
            }
            glDisable(GL_SCISSOR_TEST);glDisable(GL_BLEND);
        }
        GLenum err=glGetError();
        if(err!=GL_NO_ERROR){fprintf(stderr,"OpenGL error %x\n",err);break;}
        const char *proof_path=getenv("BLOO3D_SCREEN");
        if(proof_path&&*proof_path&&(f.flags&16)){
            // the finished frame with its HUD (tests)
            uint8_t *rgb=malloc((size_t)dw*dh*3);
            FILE *o=rgb&&!br_capture(rgb,(size_t)dw*dh*3)?fopen(proof_path,"wb"):NULL;
            if(o){fprintf(o,"%d %d\n",dw,dh);fwrite(rgb,1,(size_t)dw*dh*3,o);fclose(o);}
            free(rgb);captured=1;
        }
        if(timing)glFinish(); // (measurements: the GPU's own time, no waiting for the screen)
        SDL_GL_SwapWindow(window);
        if(f.flags&IDLE)SDL_WaitEventTimeout(NULL,30);
        if(!timing&&(!vsync||getenv("BLOO3D_HIDDEN")))SDL_Delay(8);
    }
    free(scene.all);free(scene.depth);free(scene.first);free(scene.length);
    SDL_StopTextInput();br_close();return status;
}
#else
int32_t br_paint(void){fprintf(stderr,"This window needs macOS\n");return 1;}
#endif
