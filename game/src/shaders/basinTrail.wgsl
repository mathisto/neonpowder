// Course-only surface. Feather the margins back into unpacked snow.
var<private> parkDeck: vec4f = vec4f(0.);
fn groomHash(a: i32, b: i32, c: i32) -> f32 {
    return fract(sin(f32(a + b + c) * 7.93) * 354.6);
}
fn groomField(p: vec2f) -> vec3f {
    let west = -42. * smoothstep(640.,885.,p.y) * (1. - smoothstep(1195.,1440.,p.y));
    let east = 54. * smoothstep(1250.,1495.,p.y) * (1. - smoothstep(1805.,2050.,p.y));
    let d = min(abs(p.x),min(abs(p.x-west),abs(p.x-east)));
    return vec3f(d - 11. + 0.6 * sin(p.y * 0.052),p.x,0.);
}
fn whaleField(p: vec2f) -> vec2f { return vec2f(0.); }
fn landmarkPaint(p: vec2f, pw: f32, record: f32) -> vec4f { return vec4f(0.); }
fn parkPaint(p: vec2f, pw: f32) -> vec4f {
    let finish = abs(p.y - 2204.);
    let check = (i32(floor(p.x)) + i32(floor(p.y))) & 1;
    return vec4f(0.03,0.12,0.19,select(0.,0.85,finish < 1. && check == 1 && abs(p.x)<19.));
}
const GROOM_PASS_W: f32 = 4.0;
