"""
What the other riders wear instead: a beanie, a hood up, hair, a puffer, a
vest over a sweater, ski boots and a backpack. Fitted to the same head, body
and feet as the player's clothes, and only ever drawn at crowd detail.
"""
from light import *
import dress as D

S_ = T.HEAD_SIZE


def e_beanie(P):
    # A crown with some slack at the back, over the skull, down to the brow and the ears.
    e = smin(ellipsoid(P, T.H + [0, .020, -.010], (.116, .136, .136)), ellipsoid(P, T.H + [0, .088, -.050], (.082, .068, .080)), .05)
    return e


def f_beanie(P):
    q = P - T.H
    x, y, z = q.T
    e = e_beanie(P)
    # Ribs run up to the crown.
    a = np.arctan2(x, z + .010)
    e = e + .0016 * np.cos(a * 34) * K.step(.13, .05, y)
    d = shell(e, .016)
    edge = np.interp(z, [-.13, -.04, .06, .13], [-.036, -.024, .030, .046])
    d = smax(d, edge - y, .006)
    # The brim is turned up: one more thickness, five centimeters high.
    cuff = np.maximum(np.maximum(e - .0095, -(e + .004)), np.maximum(edge - y - .002, y - edge - .052))
    d = smin(d, cuff, .006)
    pom = ellipsoid(P, T.H + [0, .186, -.030], (.034, .031, .034)) + .003 * np.sin(x * 260) * np.sin(y * 240) * np.sin(z * 250)
    return smin(d, pom, .004)


def f_skull(P):
    return smax(T.f_head(P), P[:, 1] - T.H[1] - .20, .01)


def f_hair(P):
    """Long hair over a bare head, gathered at the nape and down the back."""
    q = P - T.H
    x, y, z = q.T
    e = ellipsoid(P, T.H + [0, .014, -.014], (.110, .134, .134))
    a = np.arctan2(x, y + .05)
    e = e + .0022 * np.sin(a * 26 + 9 * z) * K.step(.10, -.02, z)
    line = np.interp(z, [-.15, -.06, .02, .075, .12], [-.105, -.090, -.060, .055, .085])
    d = smax(shell(e, .018), line - y, .012)
    t = np.clip(-(y + .05) / .27, 0, 1)
    c = np.stack([.012 * np.sin(t * 5), y, -.132 - .055 * np.sin(np.minimum(t * 1.8, 1) * 1.57)], axis=1)
    w = .050 * (1 - .60 * t ** 1.5) - .016 * (1 - np.minimum(t * 6, 1))
    tail = np.maximum(np.hypot((q - c)[:, 0] * .85, (q - c)[:, 2] * 1.25) - w, np.maximum(y + .035, -.33 - y))
    tail = tail + .0022 * np.sin(np.arctan2((q - c)[:, 0], (q - c)[:, 2]) * 9 + y * 40)
    d = smin(d, tail, .02)
    band = np.maximum(np.hypot((q - c)[:, 0], (q - c)[:, 2] * 1.2) - .032, np.abs(y + .066) - .007)
    return np.minimum(d, band)


def e_hoodup(P):
    """Three panels sewn together: flatter over the top and sides than an egg, with the slack at the back."""
    q = np.abs(P - T.H - [0, .012, -.022]) / [.138, .158, .166]
    e = ((q ** 2.5).sum(axis=1) ** .4 - 1) * .145
    e = smin(e, ellipsoid(P, T.H + [0, .058, -.122], (.074, .078, .068)), .06)
    return smin(e, capsule(P, (0, 1.42, -.030), (0, 1.58, -.030), .140, .132), .05)


def panel(P):
    """Below zero on the hood's middle panel, brow to nape."""
    y, z = P[:, 1] - T.H[1], P[:, 2] - T.H[2]
    w = .058 - .016 * K.step(.02, -.13, y) + .010 * K.step(-.02, .10, z)
    return np.maximum(np.abs(P[:, 0]) - w, -.115 - y)


def opening(P):
    """The hole for the face: a tall oval, chin to brow."""
    return (np.hypot(P[:, 0] / .124, (P[:, 1] - T.H[1] + .026) / .112) - 1) * .1


CINCH = .030


def f_hoodup(P):
    """The hood up: side seams, a strap that draws it in behind, folds where the neck turns, a stiff bill."""
    x, y, z = (P - T.H).T
    e = e_hoodup(P)
    back = K.step(.05, -.05, z)
    a = np.arctan2(x, -z)
    # The side seams stand up a little, and the panels fall away from them.
    e = e - .0050 * np.exp(-((np.abs(x) - .057) / .012) ** 2) * K.step(-.12, -.05, y)
    # Drawn in under the strap, puckered above and below it.
    near = np.exp(-((y - CINCH) / .050) ** 2)
    e = e + back * (.0085 * np.exp(-((y - CINCH) / .015) ** 2) - .0050 * near * np.sin(a * 15 + 1.5 * np.sin(a * 4)))
    # Folds stack up between the nape and the shoulders and run round toward the chin.
    fold = P[:, 1] + .30 * np.maximum(z + .02, 0) + .10 * np.abs(x)
    e = e - .0095 * np.sin(fold * 118 + .8 * np.sin(a * 2.5)) * K.step(-.045, -.080, y) * K.step(-.215, -.170, y)
    # Creases from the cheek back.
    e = e - .0045 * np.sin((y + .25 * z) * 88 + 1.0) * K.step(.03, .07, np.abs(x)) * K.step(.10, .04, z) * K.step(-.12, -.03, z) * K.step(.09, .03, y)
    d = shell(e, .012)
    face = opening(P)
    d = scut(d, np.maximum(face, .035 - z), .008)
    d = smax(d, 1.462 - P[:, 1] + .10 * np.maximum(z, 0), .006)
    # A rolled edge with the cord in it.
    roll = np.hypot(face, e + .004) - .0095
    d = smin(d, np.maximum(roll, .035 - z), .004)
    # The bill: a stiffened strip that carries on over the brow.
    front = .152 + .026 * np.sqrt(np.maximum(1 - (x / .112) ** 2, 0))
    bill = np.maximum(np.abs(face - .010 + .10 * np.maximum(z - .10, 0)) - .0048, np.maximum(np.maximum(z - front, .060 - z), .030 - y))
    d = smin(d, bill, .008)
    # The strap and its buckle.
    strap = np.maximum(np.abs(y - CINCH) - .0085, np.abs(e + .0055) - .0045)
    d = np.minimum(d, np.maximum(strap, z + .035))
    return np.minimum(d, box(P, T.H + [0, CINCH, -.196], (.017, .013, .010), .004))


def hood_edge(P):
    return np.maximum(opening(P) - .0155, .050 - (P[:, 2] - T.H[2]))


def hood_strap(P):
    q = P - T.H
    return np.maximum(np.abs(q[:, 1] - CINCH) - .0095, q[:, 2] + .030)


def relief_hoodup(P):
    """Seams and stitches down both sides of the panel, and a row round the face."""
    q = P - T.H
    wide = lambda f, w=.0032: -.0030 * np.exp(-(f / w) ** 2) + .0014 * np.exp(-((np.abs(f) - .0085) / .0026) ** 2) * (np.mod(q[:, 1] + q[:, 2], .013) < .008)
    return wide(panel(P)) + np.where(q[:, 2] > .02, wide(opening(P) - .026), 0)


def tubes(P, along, pitch, high):
    """Baffles: rounded rolls with a tight stitch between them."""
    t = np.mod(along / pitch, 1)
    return high * (np.sqrt(np.sin(t * np.pi) + 1e-4) - .55)


def torso(P):
    return T.loft(P, [(0.70, .196, .150, -.006), (0.80, .204, .158, -.006), (0.90, .206, .160, -.006), (1.02, .206, .158, -.004), (1.15, .214, .158, 0), (1.27, .226, .156, .002),
                      (1.36, .216, .142, -.004), (1.42, .160, .118, -.008), (1.465, .120, .110, -.004), (1.54, .116, .114, .004), (1.62, .116, .114, .010)], 2.3)


def sleeve(P, s, u, fat, thin):
    A, C, D = J[u], J[u + 1], J[u + 2]
    return smin(capsule(P, A + [s * -.01, -.012, 0], C, fat, fat * .93), capsule(P, C, D + K.AXIS[u + 1] * .06, fat * .93, thin), .035)


def crumple(P, k):
    x, y, z = P.T
    return k * (np.sin(x * 47 + 3 * np.sin(y * 31)) * np.sin(y * 53 + 2 * np.sin(z * 37)) * np.sin(z * 43 + 1.3))


def f_puffer(P):
    d = torso(P)
    b = tubes(P, P[:, 1] - T.HEM - .036 - .010 * np.abs(P[:, 0]) / .2, .083, .020)
    d = d - b - crumple(P, .0035)
    for s, u, _ in T.SIDES:
        a = sleeve(P, s, u, .098, .070)
        n1 = (P - J[u]) @ K.AXIS[u]
        n2 = K.UPPER_LEN + (P - J[u + 1]) @ K.AXIS[u + 1]
        t = np.where((P - J[u + 1]) @ K.unit(K.AXIS[u] + K.AXIS[u + 1]) < 0, n1, n2)
        d = smin(d, a - tubes(P, t + .03, .080, .017) - crumple(P, .003), .045)
    return d


def f_vest(P):
    d = torso(P) - .004 - tubes(P, P[:, 1] - T.HEM - .036, .083, .019) - crumple(P, .0035)
    # Cut away at the armholes, where the sweater's sleeves come out.
    d = smax(d, np.abs(P[:, 0]) * .97 - .222 - .25 * np.maximum(1.30 - P[:, 1], 0), .02)
    for s, u, _ in T.SIDES:
        a = sleeve(P, s, u, .074, .052)
        n = (P - J[u + 1]) @ K.unit(K.AXIS[u] + K.AXIS[u + 1])
        a = a - .006 * np.sin(n * 105 + 4 * P[:, 2] * 10) * np.exp(-(n / .09) ** 2) - crumple(P, .003)
        d = np.minimum(d, a)
    return d


def f_skiboot(P):
    x, y, z = P.T
    foot = ellipsoid(P, (.003, .058, .085), (.056, .058, .104))
    foot = smin(foot, box(P, (.002, .050, .020), (.050, .044, .118), .030), .02)
    lean = .16 * np.maximum(y - .10, 0)
    q = P - np.stack([0 * y, 0 * y, lean], axis=1)
    shaft = box(q, (0, .185, -.030), (.056, .130, .066), .045)
    d = smin(foot, shaft, .022)
    # The cuff laps over the lower shell, open at the shin; the tongue fills it.
    cuff = np.maximum(shaft - .006, np.maximum(.128 + .30 * (z + .03) - y, y - .30))
    d = smin(d, cuff, .003)
    d = scut(d, np.maximum(np.abs(x) - .011, np.maximum(-(foot + .010), np.maximum(y - .13, .01 - z))), .004)
    # Three buckles across the instep and shin.
    for h, zz, w in ((.088, .092, .050), (.125, .050, .050), (.178, .046, .054)):
        c = np.array([.012, h, zz])
        d = smin(d, box(P, c, (w * .62, .0062, .014), .003), .003)
    sole = smax(T.footprint(P, .0005), np.abs(y - .013) - .013, .004)
    for zz in (.148, -.108):
        sole = smin(sole, box(P, (.001, .013, zz), (.034, .013, .014), .003), .004)
    sole = scut(sole, np.maximum(np.abs(z - .015) - .040, y - .008), .003)
    return smin(d, sole, .004)


def f_pack(P):
    x, y, z = P.T
    q = P - np.stack([0 * x, 0 * x, -.06 * (y - 1.1)], axis=1)
    d = box(q, (0, 1.115, -.232), (.125, .165, .062), .045)
    d = smin(d, box(q, (0, 1.045, -.296), (.098, .078, .022), .022), .012)
    lid = np.maximum(np.abs(d) - .003, np.abs(y - 1.212 - .10 * (z + .23)) - .003)
    d = scut(d, lid, .003)
    for s in (-1, 1):
        d = smin(d, box(q, (s * .068, 1.115, -.292), (.009, .150, .006), .003), .003)
    return smin(d, capsule(P, (-.03, 1.293, -.215), (.03, 1.293, -.215), .008, .008), .006)


# The wall nobody sees, for what is a shell round the head.
INSIDE = {"beanie": lambda c: e_beanie(c) < -.004, "hoodup": lambda c: (e_hoodup(c) < .000) & (c[:, 2] < .085),
          "hair": lambda c: ellipsoid(c, T.H + [0, .014, -.014], (.110, .134, .134)) < -.005}


HI = {
    "beanie": (f_beanie, (-.15, 1.60, -.20), (.15, 1.92, .16), .0032), "skull": (f_skull, (-.12, 1.48, -.14), (.12, 1.82, .14), .005),
    "hair": (f_hair, (-.15, 1.31, -.27), (.15, 1.85, .15), .0032), "hoodup": (f_hoodup, (-.19, 1.44, -.23), (.19, 1.88, .21), .0034),
    "puffer": (f_puffer, (-.88, .68, -.34), (.88, 1.62, .56), .0068), "vest": (f_vest, (-.88, .68, -.34), (.88, 1.62, .56), .0068),
    "skiboot": (f_skiboot, (-.08, -.005, -.14), (.08, .33, .19), .0028), "pack": (f_pack, (-.15, .92, -.35), (.15, 1.32, -.15), .0036),
}


def raw(n):
    f, lo, hi, vox = HI[n]

    def go():
        reset()
        o = sculpt(n, f, lo, hi, vox)
        T.smooth(o, 2)
        if n in ("puffer", "vest"):
            T.slice_off(o, T.JACKET_OPEN)
            modify(o, "TRIANGULATE")
        return T.pack(o)
    return cached("raw-" + n, src(f, torso, sleeve, tubes, crumple, e_beanie, e_hoodup, opening) + repr(HI[n][1:]) + str(T.HEM), go)


def down(n, tris, size, slot, seams=None, angle=55):
    """A light copy by decimation, its UVs, and the dense one."""
    d = raw(n)
    hi = T.unpack(n + "_hi", d)
    if n in INSIDE:
        c, m = centers(hi)
        away = np.einsum("nk,nk->n", m, c - (T.H + [0, 0, -.02]))
        trim(hi, lambda c: ~(INSIDE[n](c) & (away < 0)))
    o = reduce(hi, tris, n)
    if seams:
        c, _ = centers(o)
        unwrap_by(o, *seams(o, c))
    else:
        unwrap(o, angle, .008)
        pack_uv(o, .008, False)
    return o, hi, slots_of(o, slot), size


def by_arm(o, c):
    lab, ang = arm_side(c)
    return np.where(lab == 0, np.where(c[:, 2] > -.006, 1, 2), lab * 10), ang


PIECES.update(
    beanie=lambda: down("beanie", 460, 256, 5), skull=lambda: down("skull", 160, 128, 4), hair=lambda: down("hair", 520, 256, 14),
    hoodup=lambda: down("hoodup", 900, 256, 0), puffer=lambda: down("puffer", 1500, 512, 0, by_arm), vest=lambda: down("vest", 1500, 512, 0, by_arm),
    skiboot=lambda: down("skiboot", 420, 256, 3), pack=lambda: down("pack", 420, 256, 15),
)
LEVELS.update(beanie=(460, 90), skull=(140, 36), hair=(520, 90), hoodup=(900, 110), puffer=(1500, 300), vest=(1500, 300), skiboot=(260, 48), pack=(300, 60))
def soft_head(P):
    """What the goggle strap lies on without a helmet: a beanie or hair, as one smooth form."""
    return smin(ellipsoid(P, T.H + [0, .016, -.012], (.121, .150, .142)), ellipsoid(P, T.H + [0, -.06, .03], (.085, .08, .075)), .03)


PIECES["bits_soft"] = lambda: p_bits(soft_head)
LEVELS["bits_soft"] = LEVELS["bits"]
RAW.update({n: (lambda n=n: raw(n)) for n in HI})
# The crowd's coats are shaded without a hood on their backs: half of them have it up.
PIECES["coat"], LEVELS["coat"] = PIECES["jacket"], LEVELS["jacket"]
NEAR.update(coat=("gaiter",), puffer=("gaiter",), vest=("gaiter",), beanie=("gaiter",), bits_soft=("gaiter",), skull=(), hair=("jacket", "hood"),
            hoodup=("jacket", "gaiter"), skiboot=(), pack=("jacket", "hood"))


def cuff_up(P):
    """The beanie's turned-up brim, below zero; and its pompom."""
    z = P[:, 2] - T.H[2]
    y = P[:, 1] - T.H[1]
    return np.minimum(y - np.interp(z, [-.13, -.04, .06, .13], [-.036, -.024, .030, .046]) - .053, .158 - y)


BANDS = [(1, D.yoke), (1, lambda P: P[:, 1] - (T.HEM + .036)), (1, lambda P: D.cuff(P) - .050)]
D.CUTS.update(
    beanie=[(D.LID, cuff_up)], skull=[], hair=[(D.TRIM, lambda P: np.maximum(np.abs(P[:, 1] - T.H[1] + .066) - .009, P[:, 2] - T.H[2] + .085))],
    hoodup=[(D.YOKE, panel), (D.TRIM, hood_edge), (D.LEATHER, hood_strap)], puffer=BANDS, vest=[(D.TRIM, lambda P: .216 + .25 * np.maximum(1.30 - P[:, 1], 0) - np.abs(P[:, 0]) * .97)] + BANDS[1:2],
    skiboot=[(D.SOLE, lambda P: P[:, 1] - .027), (D.LID, lambda P: np.maximum(np.maximum(.128 + .30 * (P[:, 2] + .03) - P[:, 1], P[:, 1] - .30), 0) - .0005)],
    pack=[(D.TRIM, lambda P: np.maximum(np.abs(np.abs(P[:, 0]) - .068) - .010, P[:, 2] + .285 - .06 * (P[:, 1] - 1.1)))],
)
D.RELIEF["hoodup"] = relief_hoodup
