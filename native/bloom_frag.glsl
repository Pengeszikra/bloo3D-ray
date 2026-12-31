#version 330 core
// What is brighter than the picture can show, small (first) and blurred one way.
uniform sampler2D image, aux;
uniform int first;
uniform vec2 way;
in vec2 uv;
out vec4 pixel;
void main(){
    if(first==1){
        ivec2 q=ivec2(gl_FragCoord.xy)*4,top=textureSize(aux,0)-1;
        vec3 sum=vec3(0);
        for(int y=0;y<4;y++)for(int x=0;x<4;x++){
            ivec2 at=min(q+ivec2(x,y),top);
            sum+=pow(texelFetch(image,at,0).rgb,vec3(2.2))*min(texelFetch(aux,at,0).g,4.);
        }
        pixel=vec4(sum/16.,1.);
        return;
    }
    const float w[5]=float[5](.227027,.1945946,.1216216,.054054,.016216);
    vec3 sum=texture(image,uv).rgb*w[0];
    for(int i=1;i<5;i++)sum+=(texture(image,uv+way*float(i)).rgb+texture(image,uv-way*float(i)).rgb)*w[i];
    pixel=vec4(sum,1.);
}
