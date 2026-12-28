# Kit recipes

`--build` makes a model from a short text file. One word a line, then its numbers. Metres, y up, angles in degrees.

```sh
./bloo3d-ray --build tower.kit tower.3draft
./bloo3d-ray --path tower.3draft tower.png 1280 64
```

```
scene tower
mat cream #ddd3bd rough=0.7
mat yellow #eab52e
mat lamp #ffb347 emit=1.6

def window x                      // a piece of one's own, used by its name
  box lamp x 1.2 1.51 0.5 0.8 0.04
end

part body
frustum cream/yellow 0 0 0  4 6 3  3 2
for i 0 3
  window i-1
end
mirror x
  tube yellow 0.06 6  1.4 6 0  1.4 7 0  0.4 7.6 0
end
```

A paint is one name, or `side/top`. `name+` and `name-` are a lighter and a darker shade of it.
A number may be an expression without spaces: `i*2.4-1`, `(a+b)/2`, `7%3`, `sin(30)`, `cos`, `abs`, `floor`, `sqrt`, and `rnd(i)`, which is 0 to 1 and the same every time.
A wrong line is reported with its number.

## Solids

Every solid is closed and turns outward by itself, in a mirror too.

| Line | What |
| --- | --- |
| `box M x y z w h d [bevel]` | x and z are its middle, y its bottom |
| `frustum M x y z w h d topw topd [shiftx shiftz]` | A box with another top |
| `cyl M axis x y z r h [sides] [r2]` | From the point along the axis |
| `ring M axis x y z inner outer h [sides]` | |
| `ball M x y z r [sides] [squash]` | |
| `tube M r sides x y z x y z ...` | Along points, mitred at the bends |
| `slab M axis from depth u v u v ...` | An outline with thickness. Axis z reads x y, axis y reads x z, axis x reads z y |
| `loft M` ... `end` | Rows `sec x y z x y z ...`, one ring each, and `strip M M ...` for the sides |
| `plates M x y z ux uy uz vx vy vz nu nv gap thick [seed]` | Raised panels in three shades on the rectangle u × v |
| `rail M x0 z0 x1 z1 y step` | A railing |
| `face M x y z ...` | One polygon, a sheet |

## Blocks

`part NAME` begins an object. These end with `end`:
`for i 0 5 [step]` (5 is left out), `if x` (when x is above 0), `at x y z [turn]`, `turn axis degrees`, `size s` or `size x y z`, `mirror x` or `mirror z` (both halves), `group`, and `def NAME a b $c`.
A def takes numbers. A parameter with `$` takes a word, such as a paint. `let x 3+i` names a number.

## Marks

These are not geometry. They go into `metadata.marks` of the scene as `{ kind, id, color, at }`, for a program that uses the place:
`sign TEXT_WITH_SPACES #rrggbb x y z yaw pitch size`, `lamp x y z reach [r g b]`, `walk ID x0 z0 x1 z1`, `door x0 z0 x1 z1`, `solid x0 z0 x1 z1`, `spot ID x z yaw`.
