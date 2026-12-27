// SDL and GL resource ownership is confined to the main thread.
#define SDL_MAIN_HANDLED
#include <SDL2/SDL.h>
#ifdef __APPLE__
#define GL_SILENCE_DEPRECATION
#include <OpenGL/gl3.h>
#else
#define GL_GLEXT_PROTOTYPES 1
#include <SDL2/SDL_opengl.h>
#endif
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <math.h>
#include <string.h>

typedef struct { GLuint fbo, texture; int size; } Target;
static Target shadow_map, mirror;
static GLuint vao,vbo;
static float focus[3], editor_distance;
static GLuint model, backdrop, shadow, rain, toolbar, proof, image;
static SDL_Window *window;
static SDL_GLContext context;
static int opaque_count, count, width, height, hover, dragging, vsync, hosted;
static float radius, half_y, ground, cell;
static double dx,dy;
static const char *tools[]={"Drag to orbit   Scroll to zoom   P to ray trace",
    "Play / Pause   [Space]", "Slower   [-]", "Faster   [+]",
    "Dim lights   [", "Brighten lights   ]", "Polish   [,]", "Matte   [.]",
    "Studio / Night / Rain   [W]", "Reset   [R]", "Save PNG   [S]"};

static GLuint program(const char *vs,const char *fs){
    GLuint p=glCreateProgram();
    char log[2048];
    GLint ok;
    for(int i=0;i<2;i++){
        GLuint sh=glCreateShader(i?GL_FRAGMENT_SHADER:GL_VERTEX_SHADER);
        glShaderSource(sh,1,i?&fs:&vs,NULL);
        glCompileShader(sh);
        glGetShaderiv(sh,GL_COMPILE_STATUS,&ok);
        if(!ok){
            glGetShaderInfoLog(sh,sizeof log,NULL,log);
            fprintf(stderr,"Shader compilation: %s\n",log);
            return 0;
        }
        glAttachShader(p,sh);
        glDeleteShader(sh);
    }
    glLinkProgram(p);
    glGetProgramiv(p,GL_LINK_STATUS,&ok);
    if(!ok){
        glGetProgramInfoLog(p,sizeof log,NULL,log);
        fprintf(stderr,"Program link: %s\n",log);
        return 0;
    }
    return p;
}

static int target(Target *t,int size,int depth){
    t->size=size;
    glGenFramebuffers(1,&t->fbo);
    glBindFramebuffer(GL_FRAMEBUFFER,t->fbo);
    glGenTextures(1,&t->texture);
    glBindTexture(GL_TEXTURE_2D,t->texture);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA8,size,size,0,GL_RGBA,GL_UNSIGNED_BYTE,NULL);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,depth?GL_LINEAR:GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,t->texture,0);
    if(depth){
        GLuint rb;
        glGenRenderbuffers(1,&rb);
        glBindRenderbuffer(GL_RENDERBUFFER,rb);
        glRenderbufferStorage(GL_RENDERBUFFER,GL_DEPTH_COMPONENT24,size,size);
        glFramebufferRenderbuffer(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_RENDERBUFFER,rb);
    }
    return glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE;
}

void br_close(void){
    // All GL allocations belong to this unshared context.
    if(context) SDL_GL_DeleteContext(context);
    if(window) SDL_DestroyWindow(window);
    SDL_Quit();
}

int32_t br_open(const uint8_t *bytes,size_t n,uint64_t opaque,int32_t hidden){
    if(n%32 || n/32>INT32_MAX || opaque>n/32)return 1;
    count=(int)(n/32);
    opaque_count=(int)opaque;
    SDL_SetMainReady();
    if(SDL_Init(SDL_INIT_VIDEO)!=0)goto error;
#ifdef __APPLE__
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION,4);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION,1);
#else
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION,3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION,3);
#endif
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK,SDL_GL_CONTEXT_PROFILE_CORE);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_FLAGS,SDL_GL_CONTEXT_FORWARD_COMPATIBLE_FLAG);
    SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE,24);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER,1);
    if(hosted){
        SDL_GL_SetAttribute(SDL_GL_MULTISAMPLEBUFFERS,1);
        SDL_GL_SetAttribute(SDL_GL_MULTISAMPLESAMPLES,4);
    }
    int wide=1280,high=720;
    const char *size=getenv("BLOO3D_SIZE"); // (measurements: "1440x900")
    if(size&&(sscanf(size,"%dx%d",&wide,&high)!=2||wide<460||high<320||wide>8192||high>8192)){wide=1280;high=720;}
    Uint32 flags=SDL_WINDOW_OPENGL|SDL_WINDOW_RESIZABLE|SDL_WINDOW_ALLOW_HIGHDPI;
    window=SDL_CreateWindow("Bloo3D-Ray Studio",SDL_WINDOWPOS_CENTERED,SDL_WINDOWPOS_CENTERED,
                            wide,high,flags|(hidden?SDL_WINDOW_HIDDEN:SDL_WINDOW_SHOWN));
    if(!window)goto error;
    SDL_SetWindowMinimumSize(window,460,320);
    context=SDL_GL_CreateContext(window);
    if(!context)goto error;
    vsync=SDL_GL_SetSwapInterval(getenv("BLOO3D_TIMING")?0:1)==0;
    fprintf(stderr,"Bloo3D-Ray Studio | %s | %s | %d triangles\n",
            glGetString(GL_RENDERER),glGetString(GL_VERSION),count/3);
    model=program(model_vs,model_fs);
    backdrop=program(floor_vs,floor_fs);
    shadow=program(shadow_vs,shadow_fs);
    rain=program(floor_vs,rain_fs);
    toolbar=program(floor_vs,toolbar_fs);
    proof=program(floor_vs,proof_fs);
    glGenTextures(1,&image);
    glBindTexture(GL_TEXTURE_2D,image);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
    if(!proof||!model||!backdrop||!shadow||!rain||!toolbar)goto error;
    if(!target(&shadow_map,512,0)||!target(&mirror,768,1))goto error;
    // Retain the scene VAO for editor overlay switches.
    glGenVertexArrays(1,&vao);
    glBindVertexArray(vao);
    glGenBuffers(1,&vbo);
    glBindBuffer(GL_ARRAY_BUFFER,vbo);
    glBufferData(GL_ARRAY_BUFFER,n,bytes,GL_STATIC_DRAW);
    const uintptr_t offsets[]={0,12,24,28};
    for(int i=0;i<4;i++){
        glEnableVertexAttribArray(i);
        glVertexAttribPointer(i,i<2?3:4,i<2?GL_FLOAT:GL_UNSIGNED_BYTE,i>=2,32,(void*)offsets[i]);
    }
    for(size_t i=0;i<n;i+=32){
        float p[3];
        memcpy(p,bytes+i,sizeof p);
        radius=fmaxf(radius,hypotf(p[0],p[2]));
        half_y=fmaxf(half_y,fabsf(p[1]));
    }
    ground=-half_y-.09f;
    glBlendFunc(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA);
    if(glGetError()==GL_NO_ERROR)return 0;
error:
    fprintf(stderr,"Studio initialization failed: %s\n",SDL_GetError());
    br_close();
    return 1;
}

double br_clock(void){return (double)SDL_GetPerformanceCounter()/SDL_GetPerformanceFrequency();}
double br_delta(int32_t axis){return axis?dy:dx;}

static int tool_at(int x,int y){
    int w,h;
    SDL_GetWindowSize(window,&w,&h);
    if(w<=0||h<=0||cell<=0)return 0;
    float col=(x/(float)w-.5f)*width/cell+5;
    float row=(1-y/(float)h)*height/cell;
    return row>.47f&&row<1.53f&&col>=0&&col<10?(int)col+1:0;
}

int32_t br_event(int32_t waiting){
    SDL_Event e;
    if(waiting && !SDL_WaitEventTimeout(NULL,120))return 0;
    if(!vsync&&!waiting)SDL_Delay(8);
    dx=dy=0;
    while(SDL_PollEvent(&e)){
        switch(e.type){
        case SDL_QUIT:return -1;
        case SDL_WINDOWEVENT:
            if(e.window.event==SDL_WINDOWEVENT_CLOSE)return -1;
            if(e.window.event==SDL_WINDOWEVENT_FOCUS_LOST)dragging=0;
            break;
        case SDL_KEYDOWN:
            switch(e.key.keysym.sym){
            case SDLK_ESCAPE:return -1;
            case SDLK_SPACE:return 1;
            case SDLK_MINUS:return 2;
            case SDLK_EQUALS:case SDLK_PLUS:return 3;
            case SDLK_LEFTBRACKET:return 4;
            case SDLK_RIGHTBRACKET:return 5;
            case SDLK_COMMA:return 6;
            case SDLK_PERIOD:return 7;
            case SDLK_p:return 13;
            case SDLK_w:return 8;
            case SDLK_r:return 9;
            case SDLK_s:if(!e.key.repeat)return 10;break;
            default:break;
            }
            break;
        case SDL_MOUSEBUTTONDOWN:
            if(e.button.button==SDL_BUTTON_LEFT){
                hover=tool_at(e.button.x,e.button.y);
                if(hover)return hover;
                dragging=1;
            }
            break;
        case SDL_MOUSEBUTTONUP:dragging=0;break;
        case SDL_MOUSEMOTION:
            hover=tool_at(e.motion.x,e.motion.y);
            if(dragging){dx+=e.motion.xrel;dy+=e.motion.yrel;}
            break;
        case SDL_MOUSEWHEEL:
            dx=e.wheel.y*(e.wheel.direction==SDL_MOUSEWHEEL_FLIPPED?-1:1);
            return 12;
        }
    }
    return dragging||dx||dy?11:0;
}

static void begin(Target *t){
    glBindFramebuffer(GL_FRAMEBUFFER,t?t->fbo:0);
    glViewport(0,0,t?t->size:width,t?t->size:height);
    glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
}
static void geometry(int reflected){
    glUseProgram(model);
    glUniform1i(glGetUniformLocation(model,"mirror"),reflected);
    glEnable(GL_DEPTH_TEST);
    glDrawArrays(GL_TRIANGLES,0,opaque_count);
    if(count>opaque_count){
        glEnable(GL_BLEND);
        glDepthMask(GL_FALSE);
        glDrawArrays(GL_TRIANGLES,opaque_count,count-opaque_count);
        glDepthMask(GL_TRUE);
        glDisable(GL_BLEND);
    }
    glDisable(GL_DEPTH_TEST);
}

static int playing;
void br_proof(const uint8_t *rgb,size_t n,uint64_t rows,uint64_t spp){
    if(n!=800*450*3)return;
    SDL_GL_GetDrawableSize(window,&width,&height);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D,image);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGB8,800,450,0,GL_RGB,GL_UNSIGNED_BYTE,rgb);
    begin(NULL);
    int w=width,h=height;
    if(w*9>h*16)w=h*16/9;else h=w*9/16;
    glViewport((width-w)/2,(height-h)/2,w,h);
    glUseProgram(proof);
    glUniform1i(glGetUniformLocation(proof,"proof"),0);
    glDrawArrays(GL_TRIANGLES,0,3);
    char title[160];
    snprintf(title,sizeof title,"Bloo3D-Ray    CPU    %u spp    %u%%    |    S save    P return",
             (unsigned)spp,(unsigned)(rows*100/450));
    SDL_SetWindowTitle(window,title);
    SDL_GL_SwapWindow(window);
}

uint64_t br_draw(double angle,double pitch,double zoom,double light,double rough,double rate,int32_t weather){
    int w,h;
    SDL_GetWindowSize(window,&w,&h);
    SDL_GL_GetDrawableSize(window,&width,&height);
    if(width<=0||height<=0||width>16384||height>16384||w<=0)return 0;
    cell=fminf(width/11.f,48.f*width/w);
    playing=rate>0;
    float a=angle*.01745329252f,b=pitch*.01745329252f;
    float c=cosf(a),s=sinf(a),cp=cosf(b),sp=sinf(b);
    float spin[]={c,0,s,0,1,0,-s,0,c},basis[]={1,0,0,0,cp,-sp,0,-sp,-cp};
    float sy=.235f,sx=sy*width/height;
    float d=fmaxf(radius*hypotf(cp,1.18f/sx)+half_y*sp,
                  radius*cp+half_y*sp+(half_y*cp+radius*sp)*1.26f/sy)/zoom;
    if(editor_distance>0)d=editor_distance;
    GLuint programs[]={shadow,model,backdrop};
    for(int i=0;i<3;i++){
        GLuint p=programs[i];
        glUseProgram(p);
        glUniformMatrix3fv(glGetUniformLocation(p,"spin"),1,GL_FALSE,spin);
        glUniformMatrix3fv(glGetUniformLocation(p,"basis"),1,GL_FALSE,basis);
        glUniform3f(glGetUniformLocation(p,"eye"),focus[0]*c-focus[2]*s,focus[1]+d*sp,focus[0]*s+focus[2]*c+d*cp);
        glUniform2f(glGetUniformLocation(p,"lens"),sx,sy);
        glUniform1f(glGetUniformLocation(p,"ground"),ground);
        glUniform1f(glGetUniformLocation(p,"finish"),rough);
        glUniform1f(glGetUniformLocation(p,"exposure"),light*(weather==1?.24:weather==2?.61:1));
        glUniform3f(glGetUniformLocation(p,"tint"),weather?.60:1,weather?.82:1,weather?1.22:1);
    }
    begin(&shadow_map);
    glUseProgram(shadow);
    glDrawArrays(GL_TRIANGLES,0,opaque_count);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D,shadow_map.texture);
    glGenerateMipmap(GL_TEXTURE_2D);
    begin(&mirror);
    geometry(1);
    begin(NULL);
    glUseProgram(backdrop);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D,mirror.texture);
    glUniform1i(glGetUniformLocation(backdrop,"shade"),0);
    glUniform1i(glGetUniformLocation(backdrop,"reflection"),1);
    glDrawArrays(GL_TRIANGLES,0,3);
    geometry(0);
    if(weather==2){
        glEnable(GL_BLEND);
        glUseProgram(rain);
        glUniform1f(glGetUniformLocation(rain,"seconds"),SDL_GetTicks()*.001f);
        glDrawArrays(GL_TRIANGLES,0,3);
        glDisable(GL_BLEND);
    }
    static char previous[256];
    char title[256];
    snprintf(title,sizeof title,"Bloo3D-Ray    %s    %.2gx    Light %.2f    Finish %+.1f    |    %s",
             weather==1?"Night":weather==2?"Rain":"Studio",rate,light,rough,tools[hover]);
    if(strcmp(title,previous)||strcmp(title,SDL_GetWindowTitle(window))){SDL_SetWindowTitle(window,title);strcpy(previous,title);}
    GLenum err=glGetError();
    if(err!=GL_NO_ERROR){fprintf(stderr,"OpenGL error %x\n",err);return 0;}
    return ((uint64_t)width<<32)|(uint32_t)height;
}

int32_t br_capture(uint8_t *pixels,size_t n){
    if(n!=(size_t)width*height*3)return 1;
    glPixelStorei(GL_PACK_ALIGNMENT,1);
    glReadPixels(0,0,width,height,GL_RGB,GL_UNSIGNED_BYTE,pixels);
    return glGetError()!=GL_NO_ERROR;
}
void br_present(void){
    glUseProgram(toolbar);
    glUniform2f(glGetUniformLocation(toolbar,"size"),width,height);
    glUniform1f(glGetUniformLocation(toolbar,"cell"),cell);
    glUniform1i(glGetUniformLocation(toolbar,"hover"),hover);
    glUniform1i(glGetUniformLocation(toolbar,"playing"),playing);
    glDrawArrays(GL_TRIANGLES,0,3);
    SDL_GL_SwapWindow(window);
}
