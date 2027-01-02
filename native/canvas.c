// Appended to window.c by build.mjs. Node runs the same editor module as
// the web page. SDL remains on the main thread of this graphics process.
#include <unistd.h>
#include <stdlib.h>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif
// The folder of this program with a slash at the end, even when a link elsewhere (Homebrew's bin) started it.
static char *program_dir(void){
#ifdef __APPLE__
    char path[4096];
    uint32_t room=sizeof path;
    char *real=_NSGetExecutablePath(path,&room)?NULL:realpath(path,NULL);
    if(real){strrchr(real,'/')[1]=0;return real;}
#endif
    char *base=SDL_GetBasePath();
    char *dir=base?strdup(base):NULL;
    SDL_free(base);
    return dir;
}

int32_t br_edit(const uint8_t *p,size_t n){
    char *dir=program_dir();
    if(!dir||n>=4096)return 1;
    char script[8192],path[4096];
    // The Spider-Paint editor draws its text with CoreText; other systems keep the first editor.
#ifdef __APPLE__
    snprintf(script,sizeof script,"%seditor/native.mjs",dir);
#else
    snprintf(script,sizeof script,"%seditor/host.mjs",dir);
#endif
    free(dir);
    if(n)memcpy(path,p,n);
    path[n]=0;
    execlp("node","node",script,path,(char*)NULL);
    perror("node");
    return 1;
}

static int upload(GLuint buffer,int n){
    void *data=malloc(n);
    if(!data||fread(data,1,n,stdin)!=(size_t)n){free(data);return 0;}
    glBindBuffer(GL_ARRAY_BUFFER,buffer);
    glBufferData(GL_ARRAY_BUFFER,n,data,GL_DYNAMIC_DRAW);
    free(data);
    return 1;
}

int32_t br_canvas(void){
    if(br_open(NULL,0,0,0))return 1;
    GLuint ui=program("#version 330 core\nlayout(location=0)in vec2 p;layout(location=1)in vec4 color;out vec4 c;void main(){gl_Position=vec4(p,0,1);c=color;}",
        "#version 330 core\nin vec4 c;out vec4 pixel;void main(){pixel=c;}");
    if(!ui){br_close();return 1;}
    GLuint layout,buf;
    glGenVertexArrays(1,&layout);glBindVertexArray(layout);
    glGenBuffers(1,&buf);glBindBuffer(GL_ARRAY_BUFFER,buf);
    glEnableVertexAttribArray(0);glVertexAttribPointer(0,2,GL_FLOAT,0,12,0);
    glEnableVertexAttribArray(1);glVertexAttribPointer(1,4,GL_UNSIGNED_BYTE,1,12,(void*)8);
    SDL_StartTextInput();
    int status=1;
    for(;;){
        int w,h;
        SDL_GetWindowSize(window,&w,&h);
        printf("[%d,%d",w,h);
        SDL_Event e;
        while(SDL_PollEvent(&e)){
            if(e.type==SDL_QUIT||(e.type==SDL_WINDOWEVENT&&e.window.event==SDL_WINDOWEVENT_CLOSE)){
                status=0;goto end;
            }
            switch(e.type){
            case SDL_MOUSEMOTION:
                printf(",[1,%d,%d]",e.motion.x,e.motion.y);break;
            case SDL_MOUSEBUTTONDOWN:case SDL_MOUSEBUTTONUP:
                printf(",[%d,%d,%d,%d,%d]",e.type==SDL_MOUSEBUTTONDOWN?2:3,e.button.x,e.button.y,
                    !!(SDL_GetModState()&KMOD_SHIFT),e.button.clicks);break;
            case SDL_MOUSEWHEEL:
                printf(",[4,%d]",e.wheel.y*(e.wheel.direction==SDL_MOUSEWHEEL_FLIPPED?-1:1));break;
            case SDL_KEYDOWN:case SDL_KEYUP:
                printf(",[%d,%d,%d,%d,%d]",e.type==SDL_KEYDOWN?5:6,e.key.keysym.sym,
                    !!(e.key.keysym.mod&KMOD_SHIFT),!!(e.key.keysym.mod&(KMOD_CTRL|KMOD_GUI)),e.key.repeat);break;
            case SDL_TEXTINPUT:
                printf(",[7");
                for(unsigned char *s=(unsigned char*)e.text.text;*s;s++)printf(",%d",*s);
                printf("]");break;
            case SDL_WINDOWEVENT:if(e.window.event==SDL_WINDOWEVENT_FOCUS_LOST)printf(",[8]");break;
            }
        }
        puts("]");fflush(stdout);
        // Little-endian header, camera, optional 32-byte mesh and 12-byte HUD vertices.
        int32_t head[4];float camera[8];
        if(fread(head,sizeof head,1,stdin)!=1)break;
        int n=head[0],hud=head[1];
        if(n==-2){status=0;break;}
        if(n< -1||n>512*1024*1024||(n>=0&&(n%96||head[2]<0||head[2]>n/32))||
           hud<0||hud>32*1024*1024||hud%36||fread(camera,sizeof camera,1,stdin)!=1)break;
        glBindVertexArray(vao);
        if(n>=0){
            if(n&&!upload(vbo,n))break;
            count=n/32;opaque_count=head[2];ground=camera[6];
        }
        memcpy(focus,camera+3,sizeof focus);editor_distance=camera[2];
        if(!br_draw(camera[0],camera[1],1,camera[7],0,0,head[3]))break;
        glBindVertexArray(layout);
        if(hud){
            if(!upload(buf,hud))break;
            glEnable(GL_BLEND);glUseProgram(ui);
            glDrawArrays(GL_TRIANGLES,0,hud/12);glDisable(GL_BLEND);
        }
        SDL_GL_SwapWindow(window);
        if(!vsync)SDL_Delay(8);
    }
end:
    SDL_StopTextInput();br_close();return status;
}
