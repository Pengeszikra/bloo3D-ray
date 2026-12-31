#version 330 core
// How much of the light from all round a point misses because something stands close to it, at half size.
uniform sampler2D aux;
uniform vec4 view; // where the scene is drawn, in pixels
uniform vec2 lens;
uniform float reach;
out vec2 hidden;
float far(ivec2 q){return texelFetch(aux,clamp(q,ivec2(0),textureSize(aux,0)-1),0).r;}
vec3 spot(ivec2 q){float z=far(q);return vec3(((vec2(q)+.5-view.xy)/view.zw*2.-1.)*lens*z,z);}
void main(){
    ivec2 q=ivec2(gl_FragCoord.xy)*2;
    vec3 p=spot(q);
    hidden=vec2(1.,p.z);
    if(p.z>1e5)return;
    vec3 a=spot(q+ivec2(1,0))-p,b=p-spot(q-ivec2(1,0)),c=spot(q+ivec2(0,1))-p,d=p-spot(q-ivec2(0,1));
    vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
    if(dot(n,p)>0.)n=-n;
    float r=min(reach,p.z*lens.y*.16),wide=r/(p.z*lens.y)*view.w*.5,sum=0.;
    if(wide<2.)return;
    float turn=fract(52.9829189*fract(dot(floor(mod(gl_FragCoord.xy,4.)),vec2(.7548777,.5698403))))*6.2831853;
    for(int i=0;i<14;i++){
        float s=(float(i)+.5)/14.,w=turn+float(i)*2.3999632;
        vec3 v=spot(q+ivec2(vec2(cos(w),sin(w))*sqrt(s)*wide))-p;
        float l=length(v);
        sum+=max(dot(v,n)/max(l,1e-6)-.12,0.)*max(1.-l*l/(r*r),0.);
    }
    hidden.x=clamp(1.-sum*2.6/14.,0.,1.);
}
