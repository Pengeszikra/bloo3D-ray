// The native face of the Spider-Paint editor, appended to window.c by build.mjs. Node runs the editor
// (editor/native.mjs) and sends whole frames; this side owns the window, the GPU and the glyphs.
// One frame: Frame's head, then patches (place, length, 32 B/vertex; the one at -1 is the light), spans (36 B), edges (12 B), glyph orders (16 B), batches (20 B), HUD (20 B/vertex).
#ifdef __APPLE__
#define shadow mac_shadow // (a name of MacTypes.h too)
#include <CoreText/CoreText.h>
#include <CoreGraphics/CoreGraphics.h>
#undef shadow

typedef struct {
    int32_t mesh,patches,edges,glyphs,batches,hud,flags,cursor;
    float eye[3],right[3],up[3],forward[3],lens[2],stage[4],ground,light,near_z,sky[4];
    int32_t spans;
    float key[4],fill[4],rim[4],mat[4],fx[4],fog[4],cast[16],cast_k[4],lamps[128]; // (scene.mjs light(); it comes as a patch at LIGHT)
} Frame;
typedef struct { int32_t first,count,clear; float lo[3],hi[3]; } Span;
// The head stays 136 bytes long: 3draft-nexus passes the frames on and counts with it.
// A patch at SHOWN is a finished picture for the view: width, height, rows of RGB from the top (/preview).
enum { HEAD=offsetof(Frame,key),LIGHT=-1,SHOWN=-2 };
_Static_assert(HEAD==136&&sizeof(Frame)-HEAD==688,"a frame, as editor/native.mjs writes it");
// Three looks: Spider-Paint's light (the usual one; DARK: its light off), UNLIT (/flat: plain colours) and SHOWROOM (light strips, a shining floor).
enum { UNLIT=1,EDGES=2,QUIT=4,CAPTURE=8,IDLE=32,ASK=64,SHADOW=128,CORNERS=256,BLOOM=512,DARK=1024,SHOWROOM=2048,RENDERED=4096 };
enum { CAST=2048 };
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
    "uniform vec4 ink;out vec4 pixel;void main(){pixel=ink;}";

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
static int own_light(const Frame *f){return !(f->flags&(UNLIT|SHOWROOM));}
static void light_uniforms(GLuint p,const Frame *f){
    glUniform4fv(glGetUniformLocation(p,"key"),1,f->key);
    glUniform4fv(glGetUniformLocation(p,"fill"),1,f->fill);
    glUniform4fv(glGetUniformLocation(p,"rim"),1,f->rim);
    glUniform4fv(glGetUniformLocation(p,"mat"),1,f->mat);
    glUniform4fv(glGetUniformLocation(p,"fx"),1,f->fx);
    glUniform4fv(glGetUniformLocation(p,"fog"),1,f->fog);
    glUniform4fv(glGetUniformLocation(p,"lamps"),32,f->lamps);
    glUniformMatrix4fv(glGetUniformLocation(p,"light_view"),1,GL_FALSE,f->cast);
    glUniform4fv(glGetUniformLocation(p,"cast_k"),1,f->cast_k);
    glUniform1i(glGetUniformLocation(p,"dark"),4);
}

// What is drawn: all spans, and room for the runs of one draw call.
typedef struct { Span *all; float (*depth)[2]; GLint *first; GLsizei *length; int n; uint8_t *points; GLuint order; int clear,sorted; float from[3]; } Scene;
// See-through triangles from far to near: the ones behind are drawn first.
typedef struct { float far; uint32_t at; } Pane;
static int farther(const void *a,const void *b){float x=((const Pane*)a)->far,y=((const Pane*)b)->far;return x<y?1:x>y?-1:0;}
static void sort_clear(Scene *s,const float *eye){
    if(s->sorted&&!memcmp(s->from,eye,12))return;
    s->sorted=1;s->clear=0;memcpy(s->from,eye,12);
    size_t n=0,i=0;
    for(int k=0;k<s->n;k++)if(s->all[k].clear)n+=s->all[k].count/3;
    if(!n||n>500000)return; // (that many are drawn as they come)
    Pane *p=malloc(n*sizeof *p);
    uint32_t *index=malloc(n*12);
    if(p&&index){
        for(int k=0;k<s->n;k++)if(s->all[k].clear)for(int t=0;t<s->all[k].count;t+=3){
            float c[3]={0,0,0},q[3];
            const uint32_t at=s->all[k].first+t;
            for(int j=0;j<3;j++){memcpy(q,s->points+(size_t)(at+j)*32,12);for(int d=0;d<3;d++)c[d]+=q[d]/3;}
            float x=c[0]-eye[0],y=c[1]-eye[1],z=c[2]-eye[2];
            p[i++]=(Pane){x*x+y*y+z*z,at};
        }
        qsort(p,n,sizeof *p,farther);
        for(i=0;i<n;i++)for(int j=0;j<3;j++)index[i*3+j]=p[i].at+j;
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER,s->order); // (the scene's vertex array is bound)
        glBufferData(GL_ELEMENT_ARRAY_BUFFER,n*12,index,GL_DYNAMIC_DRAW);
        s->clear=(int)n*3;
    }
    free(p);free(index);
}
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
static void draw_scene(const Frame *f,Scene *s,GLuint look,int reflected,GLuint line,GLuint line_layout,int lines){
    float near,far;
    const int own=own_light(f);
    visible(f,s,reflected,&near,&far);
    if(!(far>0))return;
    near=fmaxf(near,f->near_z);far=fmaxf(far*1.001f,near*2);
    glEnable(GL_DEPTH_TEST);
    for(int first=1;first||far>near;first=0){
        float front=far/near<400?near:far/300,n=front*.9999f,z=far*1.0001f;
        float slab[2]={(z+n)/(z-n),2*z*n/(z-n)};
        if(!first)glClear(GL_DEPTH_BUFFER_BIT);
        glBindVertexArray(vao);
        glUseProgram(look);
        glUniform1i(glGetUniformLocation(look,"mirror"),reflected);
        glUniform2fv(glGetUniformLocation(look,"slab"),1,slab);
        draw_spans(s,0,front,far);
        glEnable(GL_BLEND);glDepthMask(GL_FALSE);
        glColorMaski(1,GL_FALSE,GL_FALSE,GL_FALSE,GL_FALSE); // (what is seen through glass keeps its own distance)
        for(int pass=0;pass<2;pass++){ // the lines, then the glass over them; the other looks draw the lines last
            if(pass==own){
                glBindVertexArray(vao);glUseProgram(look);
                if(s->clear&&!reflected)glDrawElements(GL_TRIANGLES,s->clear,GL_UNSIGNED_INT,NULL);
                else draw_spans(s,1,front,far);
            }else if(lines){
                glBindVertexArray(line_layout);glUseProgram(line);
                if(f->flags&DARK)glUniform4f(glGetUniformLocation(line,"ink"),.85f,.85f,.85f,.55f);
                else if(own)glUniform4f(glGetUniformLocation(line,"ink"),0,0,0,.4f);
                else glUniform4f(glGetUniformLocation(line,"ink"),.07f,.07f,.065f,.85f);
                glUniform2fv(glGetUniformLocation(line,"slab"),1,slab);
                glDrawArrays(GL_LINES,0,lines);
            }
        }
        glColorMaski(1,GL_TRUE,GL_TRUE,GL_TRUE,GL_TRUE);
        glDepthMask(GL_TRUE);glDisable(GL_BLEND);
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

// Corner shading and bloom: the scene is drawn once with the distance and the surplus light of every pixel beside its
// colour, what they need is worked out small, and one pass puts the picture together.
typedef struct { GLuint smooth,rb[3],solid[2],tex[2],small_fbo[5],small[5]; int w,h; } Rich;
static void small_size(const Rich *r,int i,int *w,int *h){const int by=i==0?2:i<3?4:16;*w=(r->w+by-1)/by;*h=(r->h+by-1)/by;}
static int rich(Rich *r,int w,int h){
    if(r->w==w&&r->h==h)return 1;
    if(!r->smooth){
        glGenFramebuffers(1,&r->smooth);glGenRenderbuffers(3,r->rb);
        glGenFramebuffers(2,r->solid);glGenTextures(2,r->tex);glGenFramebuffers(5,r->small_fbo);glGenTextures(5,r->small);
    }
    r->w=w;r->h=h;
    const GLenum kinds[]={GL_RGBA8,GL_RG32F,GL_DEPTH_COMPONENT24},both[]={GL_COLOR_ATTACHMENT0,GL_COLOR_ATTACHMENT1};
    int ok=1;
    glBindFramebuffer(GL_FRAMEBUFFER,r->smooth);
    for(int i=0;i<3;i++){
        glBindRenderbuffer(GL_RENDERBUFFER,r->rb[i]);glRenderbufferStorageMultisample(GL_RENDERBUFFER,4,kinds[i],w,h);
        glFramebufferRenderbuffer(GL_FRAMEBUFFER,i<2?both[i]:GL_DEPTH_ATTACHMENT,GL_RENDERBUFFER,r->rb[i]);
    }
    glDrawBuffers(2,both);
    ok&=glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE;
    glActiveTexture(GL_TEXTURE3);
    for(int i=0;i<7;i++){
        GLuint tex=i<2?r->tex[i]:r->small[i-2];
        int tw=w,th=h;
        if(i>1)small_size(r,i-2,&tw,&th);
        GLenum kind=i==0?GL_RGBA8:i==1?GL_RG32F:i==2?GL_RG16F:GL_RGBA16F;
        glBindTexture(GL_TEXTURE_2D,tex);
        glTexImage2D(GL_TEXTURE_2D,0,kind,tw,th,0,i==1||i==2?GL_RG:GL_RGBA,i?GL_FLOAT:GL_UNSIGNED_BYTE,NULL);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,i==1||i==2?GL_NEAREST:GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,i==1||i==2?GL_NEAREST:GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
        glBindFramebuffer(GL_FRAMEBUFFER,i<2?r->solid[i]:r->small_fbo[i-2]);
        glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,tex,0);
        ok&=glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE;
    }
    return ok;
}
static void sampler(GLuint p,const char *name,int unit,GLuint texture){
    glActiveTexture(GL_TEXTURE0+unit);glBindTexture(GL_TEXTURE_2D,texture);
    glUniform1i(glGetUniformLocation(p,name),unit);
}
static void finish(Rich *r,const Frame *f,const float view[4],GLuint corners,GLuint bloom,GLuint last,GLuint into,int wide,int tall){
    int w,h;
    for(int i=0;i<2;i++){
        glBindFramebuffer(GL_READ_FRAMEBUFFER,r->smooth);glReadBuffer(GL_COLOR_ATTACHMENT0+i);
        glBindFramebuffer(GL_DRAW_FRAMEBUFFER,r->solid[i]);
        glBlitFramebuffer(0,0,r->w,r->h,0,0,r->w,r->h,GL_COLOR_BUFFER_BIT,GL_NEAREST);
    }
    glBindVertexArray(vao);
    if(f->flags&CORNERS){
        small_size(r,0,&w,&h);
        glBindFramebuffer(GL_FRAMEBUFFER,r->small_fbo[0]);glViewport(0,0,w,h);glUseProgram(corners);
        sampler(corners,"aux",5,r->tex[1]);
        glUniform4fv(glGetUniformLocation(corners,"view"),1,view);
        glUniform2fv(glGetUniformLocation(corners,"lens"),1,f->lens);
        glUniform1f(glGetUniformLocation(corners,"reach"),.12f); // (the scene is 2 wide)
        glDrawArrays(GL_TRIANGLES,0,3);
    }
    if(f->flags&BLOOM){
        glUseProgram(bloom);
        sampler(bloom,"aux",5,r->tex[1]);
        // small, across, down; the same again from there four times smaller for the wide glow
        const int from[]={-1,1,2,1,3,4},to[]={1,2,1,3,4,3};
        for(int i=0;i<6;i++){
            small_size(r,to[i],&w,&h);
            glBindFramebuffer(GL_FRAMEBUFFER,r->small_fbo[to[i]]);glViewport(0,0,w,h);
            sampler(bloom,"image",3,from[i]<0?r->tex[0]:r->small[from[i]]);
            glUniform1i(glGetUniformLocation(bloom,"first"),i==0);
            const int down=i==2||i==5;
            if(i==3)glUniform2f(glGetUniformLocation(bloom,"way"),.5f/w,.5f/h);
            else glUniform2f(glGetUniformLocation(bloom,"way"),down?0:1.f/w,down?1.f/h:0);
            glDrawArrays(GL_TRIANGLES,0,3);
        }
    }
    glBindFramebuffer(GL_FRAMEBUFFER,into);glViewport(0,0,wide,tall);glUseProgram(last);
    sampler(last,"image",3,r->tex[0]);sampler(last,"aux",5,r->tex[1]);sampler(last,"hidden",6,r->small[0]);
    sampler(last,"near_glow",7,r->small[1]);sampler(last,"wide_glow",8,r->small[3]);
    glUniform2f(glGetUniformLocation(last,"with"),f->flags&CORNERS?.85f:0,f->flags&BLOOM?.6f:0);
    glDrawArrays(GL_TRIANGLES,0,3);
}
// The key light's own picture of the scene: how far the first thing in its way is.
static int cast_target(GLuint *fbo,GLuint *map){
    glGenFramebuffers(1,fbo);glGenTextures(1,map);
    glActiveTexture(GL_TEXTURE4);glBindTexture(GL_TEXTURE_2D,*map);
    glTexImage2D(GL_TEXTURE_2D,0,GL_DEPTH_COMPONENT32F,CAST,CAST,0,GL_DEPTH_COMPONENT,GL_FLOAT,NULL);
    const GLenum set[][2]={{GL_TEXTURE_MIN_FILTER,GL_LINEAR},{GL_TEXTURE_MAG_FILTER,GL_LINEAR},{GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE},
        {GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE},{GL_TEXTURE_COMPARE_MODE,GL_COMPARE_REF_TO_TEXTURE},{GL_TEXTURE_COMPARE_FUNC,GL_LEQUAL}};
    for(int i=0;i<6;i++)glTexParameteri(GL_TEXTURE_2D,set[i][0],set[i][1]);
    glBindFramebuffer(GL_FRAMEBUFFER,*fbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,*map,0);
    glDrawBuffer(GL_NONE);glReadBuffer(GL_NONE);
    return glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE;
}

int32_t br_paint(void){
    hosted=1;
    if(br_open(NULL,0,0,getenv("BLOO3D_HIDDEN")!=NULL))return 1;
    SDL_SetWindowTitle(window,"Bloo3D-Ray");
    GLuint ui=program(paint_vs,paint_fs),line=program(edge_vs,edge_fs),
        copy=program("#version 330 core\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}",
            "#version 330 core\nuniform sampler2D kept;out vec4 pixel;void main(){pixel=texelFetch(kept,ivec2(gl_FragCoord.xy),0);}"),
        show=program("#version 330 core\nout vec2 uv;void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);uv=vec2(gl_Position.x+1.,1.-gl_Position.y)*.5;}",
            "#version 330 core\nin vec2 uv;uniform sampler2D shown;out vec4 pixel;void main(){pixel=vec4(texture(shown,uv).rgb,1);}"),shown_map,layouts[2],bufs[2],atlas;
    GLuint spider=program(spider_vert,spider_frag),caster=program(cast_vert,cast_frag),corners=program(floor_vs,corners_frag),
        bloom=program(floor_vs,bloom_frag),last_pass=program(floor_vs,finish_frag),cast_fbo,cast_map;
    if(!ui||!line||!copy||!show||!spider||!caster||!corners||!bloom||!last_pass||!cast_target(&cast_fbo,&cast_map)){br_close();return 1;}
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
    glBindTexture(GL_TEXTURE_2D,shadow_map.texture);glGenerateMipmap(GL_TEXTURE_2D); // (whole from the start: only the showroom draws into it)
    glGenTextures(1,&shown_map);glBindTexture(GL_TEXTURE_2D,shown_map);
    const GLenum soft[][2]={{GL_TEXTURE_MIN_FILTER,GL_LINEAR},{GL_TEXTURE_MAG_FILTER,GL_LINEAR},{GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE},{GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE}};
    for(int i=0;i<4;i++)glTexParameteri(GL_TEXTURE_2D,soft[i][0],soft[i][1]);
    glPixelStorei(GL_UNPACK_ALIGNMENT,1);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGB8,1,1,0,GL_RGB,GL_UNSIGNED_BYTE,"\0\0\0");
    glEnable(GL_MULTISAMPLE);
    SDL_StartTextInput();
    SDL_Cursor *cursors[]={SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_ARROW),SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_HAND),
        SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_CROSSHAIR),SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_IBEAM)};
    int status=1,edge_count=0,shown=0,captured=0;
    Scene scene={0};int room=0,changed=1,cast_old=1,floor_old=1,still=0;
    glGenBuffers(1,&scene.order);
    Rich effects[2]={{0}};float cast_was[16]={0},floor_was=0;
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
        Frame f={0};
        if(fread(&f,HEAD,1,stdin)!=1){if(SDL_QuitRequested())status=0;break;} // (a signal to stop ends the read)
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
        if(f.mesh>=0){
            room=f.mesh;glBufferData(GL_ARRAY_BUFFER,room,NULL,GL_DYNAMIC_DRAW);
            free(scene.points);
            if(!(scene.points=calloc(1,(size_t)room+1)))break;
        }
        int bad=0,meshes=0; // (the patches that change the scene)
        for(int i=0;i<f.patches&&!bad;i++){
            int32_t at[2];
            void *data=NULL;
            if(fread(at,8,1,stdin)!=1){bad=1;break;}
            if(at[0]==LIGHT){bad=at[1]!=(int)sizeof f-HEAD||fread(f.key,at[1],1,stdin)!=1;continue;}
            if(at[0]==SHOWN){
                int32_t size[2];
                bad=at[1]<8||fread(size,8,1,stdin)!=1||size[0]<1||size[1]<1||size[0]>8192||size[1]>8192||at[1]!=8+size[0]*size[1]*3||
                    !(data=malloc(at[1]-8))||fread(data,at[1]-8,1,stdin)!=1;
                if(!bad){
                    glActiveTexture(GL_TEXTURE7);glBindTexture(GL_TEXTURE_2D,shown_map);
                    glPixelStorei(GL_UNPACK_ALIGNMENT,1);
                    glTexImage2D(GL_TEXTURE_2D,0,GL_RGB8,size[0],size[1],0,GL_RGB,GL_UNSIGNED_BYTE,data);
                }
                free(data);continue;
            }
            meshes++;
            bad=at[0]<0||at[1]<=0||at[0]%32||at[1]%96||at[0]>room-at[1]||!(data=malloc(at[1]))||fread(data,at[1],1,stdin)!=1;
            if(!bad){glBufferSubData(GL_ARRAY_BUFFER,at[0],at[1],data);memcpy(scene.points+at[0],data,at[1]);}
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
        if(f.mesh>=0||meshes||f.spans>=0){changed=cast_old=floor_old=1;scene.sorted=0;}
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
        const int look=UNLIT|EDGES|SHADOW|CORNERS|BLOOM|DARK|SHOWROOM,own=own_light(&f),fine=own&&f.flags&(CORNERS|BLOOM);
        // An unchanged scene from an unchanged place is the picture it was: once it stands still it is kept.
        if(changed||was[0]!=dw||was[1]!=dh||(last.flags&look)!=(f.flags&look)||memcmp(last.eye,f.eye,offsetof(Frame,spans)-offsetof(Frame,eye))||memcmp(last.key,f.key,sizeof f-HEAD))still=0;
        else still++;
        if(still<2){
            glBindVertexArray(vao);
            camera_uniforms(shadow,&f);camera_uniforms(model,&f);camera_uniforms(backdrop,&f);camera_uniforms(line,&f);
            if(own){camera_uniforms(spider,&f);light_uniforms(spider,&f);}
            sort_clear(&scene,f.eye);
            if(own&&f.flags&SHADOW&&(cast_old||memcmp(cast_was,f.cast,sizeof cast_was))){
                for(int i=0;i<scene.n;i++)scene.depth[i][0]=scene.depth[i][1]=1;
                glActiveTexture(GL_TEXTURE4);glBindTexture(GL_TEXTURE_2D,0); // (not read while it is drawn into)
                glBindFramebuffer(GL_FRAMEBUFFER,cast_fbo);glViewport(0,0,CAST,CAST);
                glEnable(GL_DEPTH_TEST);glClear(GL_DEPTH_BUFFER_BIT);
                glEnable(GL_POLYGON_OFFSET_FILL);glPolygonOffset(1.5f,2);
                glUseProgram(caster);
                glUniformMatrix4fv(glGetUniformLocation(caster,"light_view"),1,GL_FALSE,f.cast);
                if(scene.n)draw_spans(&scene,0,0,2);
                glDisable(GL_POLYGON_OFFSET_FILL);glDisable(GL_DEPTH_TEST);
                memcpy(cast_was,f.cast,sizeof cast_was);cast_old=0;
            }
            glActiveTexture(GL_TEXTURE4);glBindTexture(GL_TEXTURE_2D,cast_map);
            if(f.flags&SHOWROOM&&(floor_old||floor_was!=f.ground)){
                floor_old=0;floor_was=f.ground;
                for(int i=0;i<scene.n;i++)scene.depth[i][0]=scene.depth[i][1]=1;
                begin(&shadow_map);
                glUseProgram(shadow);
                if(scene.n)draw_spans(&scene,0,0,2);
                glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,shadow_map.texture);glGenerateMipmap(GL_TEXTURE_2D);
            }
            glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,shadow_map.texture);
            if(!still&&f.flags&SHOWROOM){
                begin(&mirror);
                if(f.eye[1]>f.ground&&f.sky[3]==0)draw_scene(&f,&scene,model,1,0,0,0);
            }
            if(still&&!picture(&kept,dw,dh)){fprintf(stderr,"No room for a %dx%d picture\n",dw,dh);break;}
            // Corner shading and bloom on a moving Retina picture: two thirds of its size. Standing still it is drawn in full.
            const float share=still||k<2?1:2/3.f;
            Rich *deep=&effects[!still];
            if(fine&&!rich(deep,(int)ceilf(dw*share),(int)ceilf(dh*share))){fprintf(stderr,"No room for a %dx%d picture\n",dw,dh);break;}
            begin(NULL);
            const float by=fine?share:1,view[4]={f.stage[0]*k*by,(dh-(f.stage[1]+f.stage[3])*k)*by,f.stage[2]*k*by,f.stage[3]*k*by},nothing[4]={1e9f,0,0,0};
            if(fine){glBindFramebuffer(GL_FRAMEBUFFER,deep->smooth);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);}
            else if(still){glBindFramebuffer(GL_FRAMEBUFFER,kept.smooth);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);}
            glViewport(view[0],view[1],view[2],view[3]);
            glBindVertexArray(vao);glUseProgram(backdrop);
            glActiveTexture(GL_TEXTURE1);glBindTexture(GL_TEXTURE_2D,mirror.texture);
            glUniform1i(glGetUniformLocation(backdrop,"shade"),0);
            glUniform1i(glGetUniformLocation(backdrop,"reflection"),1);
            glDrawArrays(GL_TRIANGLES,0,3);
            if(fine)glClearBufferfv(GL_COLOR,1,nothing);
            draw_scene(&f,&scene,own?spider:model,0,line,layouts[1],f.flags&EDGES?edge_count:0);
            if(fine)finish(deep,&f,view,corners,bloom,last_pass,still?kept.fbo:0,dw,dh);
            else if(still){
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
        if(f.flags&RENDERED){
            glViewport(f.stage[0]*k,dh-(f.stage[1]+f.stage[3])*k,f.stage[2]*k,f.stage[3]*k);
            glBindVertexArray(vao);glUseProgram(show);
            glActiveTexture(GL_TEXTURE7);glBindTexture(GL_TEXTURE_2D,shown_map);
            glUniform1i(glGetUniformLocation(show,"shown"),7);
            glDrawArrays(GL_TRIANGLES,0,3);
            glViewport(0,0,dw,dh);
        }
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
    free(scene.all);free(scene.depth);free(scene.first);free(scene.length);free(scene.points);
    SDL_StopTextInput();br_close();return status;
}
#else
int32_t br_paint(void){fprintf(stderr,"This window needs macOS\n");return 1;}
#endif
