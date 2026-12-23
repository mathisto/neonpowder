"""Bake USGS elevations into the play corridor. Run from game/ with the study GeoTIFF."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

im = Image.open(sys.argv[1])
a = np.asarray(im)
lon, lat = im.tag_v2[33922][3:5]
dx, dy = im.tag_v2[33550][:2]
route = np.array([(-105.872,39.6243),(-105.8706,39.626),(-105.8695,39.628),
                  (-105.868,39.63),(-105.867,39.632),(-105.8665,39.634),
                  (-105.8667,39.636),(-105.8679,39.6381),(-105.8703,39.63985),(-105.87229,39.64158)])
s = np.r_[0,np.hypot(*np.diff(route*[85800,111030],axis=0).T).cumsum()]
# Straighten the study line along game +Z. X is east, preserving cross-valley contours.
z = np.arange(-640,3456,4)
x = np.arange(-1024,1024,4)
u = ((np.interp(z,s,route[:,0])[:,None]+x/85800-lon)/dx-.5).clip(0,a.shape[1]-1.001)
v = ((lat-np.interp(z,s,route[:,1]))/dy-.5).clip(0,a.shape[0]-1.001)[:,None]
i, j = u.astype(int), v.astype(int)
h = (1-v+j)*((1-u+i)*a[j,i]+(u-i)*a[j,i+1])+(v-j)*((1-u+i)*a[j+1,i]+(u-i)*a[j+1,i+1])
def smooth(y, n):
    t = np.arange(-3*n,3*n+1)
    w = np.exp(-.5*(t/n)**2)
    return np.convolve(np.pad(y,3*n,mode='edge'),w/w.sum(),mode='valid')
def ease(y):
    y = np.clip(y,0,1)
    return y*y*(3-2*y)
# Preserve vertical drop. Round small pits and spread out dangerously flat sections.
profile = smooth(h[:,256],6)
grades = np.maximum(.112,-np.gradient(profile,4))
for lip, pitch in [(420,.4),(1090,.11),(1870,.28)]:
    grades += (pitch-grades)*ease((115-abs(z-lip-17))/32)
drop = np.cumsum(grades*4)
drop -= drop[z==0]
base = -468 * drop/drop[z==2204]
ground = base[:,None] + .0023*np.maximum(abs(x)-14,0)**2
for start,offset,relief in [(640,-42,4),(1250,54,8)]:
    t = ease((z-start)/245)*ease((start+800-z)/245)
    line = t*offset
    # A raised shoulder separates the forks. Make each branch level across the board.
    lane = base + relief*t
    bank = .004*np.maximum(abs(x-line[:,None])-10,0)**2
    w = t[:,None]*ease((31-abs(x-line[:,None]))/17)
    ground += w*(lane[:,None]+bank-ground)
# Join the shaped trail to the USGS flanks, with a soft boundary berm.
outer = ease((abs(x)-82)/158)
rim = 12*ease((abs(x)-70)/62)
terrain = (ground+rim)*(1-outer) + outer*(h-h[160,256])
assert np.isfinite(terrain).all() and np.abs(terrain).max()<819
Path('public/basin.bin').write_bytes(np.rint(terrain*40).astype('<i2').tobytes())
print('Start / finish',terrain[160,256],terrain[711,256], 'grades', -np.gradient(base,4)[[265,432,627]])
