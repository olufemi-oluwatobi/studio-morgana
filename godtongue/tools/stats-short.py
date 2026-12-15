# writes sunday-games.gt: a vertical stats short in the style the user shared (dark pitch, match cards, yellow market odds,
# word-by-word captions). Every block is an element (a card or a clear sticker) whose contents sit in its own coordinates.
Y='#F2C230'; G='#9a9a9a'; W='#ffffff'; CARD='#141414'; LINE='#2c2c2c'
out=[]; o=out.append
def q(s): return s.replace('"','\\"')
o("-- Sunday games · a vertical stats short: dark pitch, match cards, model vs market, word-by-word captions.")
o("-- Figures are examples for the template, not real odds.")
o("Let there be a flat video called sunday, 1080 by 1920, on #0a0a0a, 31 s long, fps 30.")
o("\n-- the pitch, barely there")
o("make a sticker called pitch from ink, 1080 by 1920, at 540 960.")
for n,(a,b,c,d) in {'p1':(90,140,90,1780),'p2':(990,140,990,1780),'p3':(90,140,990,140),'p4':(90,1780,990,1780),'p5':(90,960,990,960),
                    'p6':(300,140,300,420),'p7':(780,140,780,420),'p8':(300,420,780,420),'p9':(300,1500,300,1780),'p10':(780,1500,780,1780),'p11':(300,1500,780,1500)}.items():
    o(f"draw a line called {n} from {a} {b} to {c} {d}, 3 wide.")
o("draw a circle called p12, 360 big, at 540 960, hollow 3.")
o("enamel the " + " and the ".join(f"p{i}" for i in range(1,13)) + " in #181818.")
o("\n-- sound: a whoosh between games, a soft hit when the market odds land (a voiceover goes in with: play @voice.mp3 as the voice)")
for t in (5.7, 16.0, 26.3): o(f"play the whoosh at {t} s, over 0.4 s, volume 0.5.")
for t in (13.1, 23.4): o(f"play the impact at {t} s, volume 0.3.")
o(f"\nstyle the captions in Inter 700, size 50, {W}, at 1470.")

def box(name,w,h,x,y,border=LINE,bw=2):
    o(f"make a card called {name} from cardstock, {w} by {h}, corners 28, at {x} {y}.")
    o(f"enamel the card in {CARD}.")
    o(f"draw a rectangle called {name}-edge, {w-bw} by {h-bw}, corners 27, hollow, {bw} wide, at {w/2} {h/2}.")
    o(f"enamel the {name}-edge in {border}.")
def clear(name,w,h,x,y): o(f"make a sticker called {name} from ink, {w} by {h}, at {x} {y}.")
def text(name,s,x,y,size,col=W,font='Inter 800',extra=''):
    o(f'write "{q(s)}" called {name} in {font}, at {x} {y}, size {size}{extra}.'); o(f"enamel the {name} in {col}.")
def badge(name,x,y,col,ini):
    o(f"draw a circle called {name}, 50 big, at {x} {y}."); o(f"enamel the {name} in {col}.")
    o(f"draw a circle called {name}-ring, 50 big, at {x} {y}, hollow 3."); o(f"enamel the {name}-ring in #e8e8e8.")
    text(name+'-ini',ini,x,y+9,24)
def enter(n,t,how='rising'): o(f"bring in the {n} at {t} s, {how}.")
def leave(ns,t):
    for n in ns: o(f"remove the {n} at {t} s, fading.")
def match(n,y,title,sub,c1,i1,c2,i2,top=None):
    h=210 if top else 170; box(n,900,h,540,y)
    if top: text(n+'-n',top,450,46,26,G,'Inter 600')
    ty=104 if top else 78
    text(n+'-t',title,450,ty,40); text(n+'-s',sub,450,ty+42,26,G,'Inter 600')
    badge(n+'-a',92,h/2+(12 if top else 0),c1,i1); badge(n+'-b',808,h/2+(12 if top else 0),c2,i2)
def stat(n,x,y,w,num,label,hot=False):
    box(n,w,230,x,y,Y if hot else LINE,4 if hot else 2)
    text(n+'-v',num,w/2,108,92,Y if hot else W); text(n+'-l',label,w/2,170,28,G,'Inter 600',', leading 1.15')
def caps(rows):
    for t,d,s,k in rows: o(f'caption "{q(s)}" at {t} s, for {d} s' + (f', "{q(k)}" in {Y}' if k else '') + '.')

# ── 0 – 5.6 s · the hook ─────────────────────────────────────────────────────
o("\n-- ── the hook ──")
clear('hook',1000,360,540,440)
text('head',"These are the games\nalmost nobody will\nwatch this Sunday.",500,150,74,W,'Inter 800',', leading 1.02, tracking -2')
o('pick out "almost nobody" from the head as nobody.'); o(f"enamel the nobody in {Y}.")
o("animate the head in word by word, rising, at 0.2 s, over 1.6 s.")
match('m1',760,'Northbridge vs Halden','Northland, Second Division','#b3202a','NB','#1f4fa8','HA')
match('m2',950,'Rivermouth vs Stanmore','Westmark, Premier League','#7a5600','RV','#333333','ST')
match('m3',1140,'Kestrel vs Dunmore','Eastvale, First League','#1c7a44','KE','#6a1b9a','DU')
enter('m1',1.9); enter('m2',2.3); enter('m3',2.7)
clear('fine',1000,90,540,1700)
text('fine-t',"18+ · For information only. Stats and odds don't guarantee results. Gamble responsibly.\nExample figures, for the template.",500,38,22,'#6b6b6b','Inter 600',', leading 1.3')
enter('fine',0.4,'fading')
leave(['hook','m1','m2','m3','fine'],5.6)
caps([(0.2,1.3,'These are the games','the games'),(1.5,2,'almost nobody will watch this Sunday.','almost nobody'),(3.6,2,"That's where the good bets hide.",'good bets hide')])

def game(k,t0,num,league,title,c1,i1,c2,i2,sA,sB,pick,model,fair,market,risk,lines):
    o(f"\n-- ── number {num} ──")
    match(k,380,title,'Sun 12:30 GMT · odds Fri',c1,i1,c2,i2,top=f'Number {num} · {league}')
    enter(k,t0)
    stat(k+'s1',320,700,420,*sA); stat(k+'s2',760,700,420,*sB,hot=True)
    enter(k+'s1',t0+0.9,'popping'); enter(k+'s2',t0+2.5,'popping'); leave([k+'s1',k+'s2'],t0+4.2)
    clear(k+'p',1000,100,540,600); text(k+'p-t',pick,500,70,54); enter(k+'p',t0+4.4)
    stat(k+'m',250,760,280,model,'Model'); stat(k+'f',540,760,280,fair,'Fair odds'); stat(k+'k',830,760,280,market,'Market',hot=True)
    enter(k+'m',t0+5.0,'popping'); enter(k+'f',t0+6.1,'popping'); enter(k+'k',t0+7.2,'popping')
    clear(k+'v',1000,140,540,1030)
    text(k+'v-t',f'{market} pays more than the risk',500,50,44); o(f'pick out "{market}" from the {k}v-t as {k}vn.'); o(f"enamel the {k}vn in {Y}.")
    text(k+'v-r',risk,500,112,30,G,'Inter 600')
    enter(k+'v',t0+8.1)
    leave([k,k+'p',k+'m',k+'f',k+'k',k+'v'],t0+10.1)
    caps([(t0+a,d,s,h) for a,d,s,h in lines])

game('g1',5.9,1,'Northland, Second Division','Northbridge vs Halden','#b3202a','NB','#1f4fa8','HA',
     ('0.60','Northbridge concede\nper home game'),('2.67','Halden concede per\naway game'),'Northbridge to win','51%','1.96','2.16',
     'The risk: they score just 1.2 a game at home.',
     [(0.1,0.9,'Number one.',None),(1.0,1.5,'Northbridge concede 0.6 at home.','0.6'),(2.6,1.6,'Away, Halden concede 2.67.','2.67'),
      (4.4,0.7,'Northbridge to win:',None),(5.1,1,'the model says 51%.','51%'),(6.2,1,'Fair odds: 1.96.','1.96'),(7.3,1.2,'The market pays 2.16.','2.16'),(8.6,1.4,'That gap is the bet.','the bet')])
game('g2',16.2,2,'Westmark, Premier League','Rivermouth vs Stanmore','#7a5600','RV','#333333','ST',
     ('5 of 6','Rivermouth home games\nover 2.5'),('4.4',"goals a game,\nStanmore's last 5"),'Over 2.5 goals','63%','1.58','1.78',
     'The risk: Stanmore away, only 2 of 6 went over.',
     [(0.1,0.9,'Number two.',None),(1.0,1.5,"Five of Rivermouth's six home games went over.",'went over'),(2.6,1.6,"Stanmore's last five averaged 4.4.",'4.4'),
      (4.4,0.7,'Over 2.5 goals:',None),(5.1,1,'the model says 63%.','63%'),(6.2,1,'Fair is 1.58.','1.58'),(7.3,1.2,'The market pays 1.78.','1.78'),(8.6,1.4,'Same story.',None)])

# ── 26.5 – 31 s · the ask ────────────────────────────────────────────────────
o("\n-- ── follow ──")
clear('end',1000,420,540,800)
text('end-t',"Two games.\nNobody watching.\nThe value is there.",500,130,74,W,'Inter 800',', leading 1.02, tracking -2')
o('pick out "Nobody watching." from the end-t as endy.'); o(f"enamel the endy in {Y}.")
o("animate the end-t in line by line, rising, at 26.6 s, over 1 s.")
text('end-f','Follow for next Sunday',500,330,40,G,'Inter 600')
enter('end',26.5,'fading')
o("bring in the fine at 27.6 s, fading.")
caps([(26.7,1.8,'Two games nobody is watching.','nobody'),(28.7,2,"Follow for next Sunday's games.",'Follow')])
open(__import__('sys').argv[1] if len(__import__('sys').argv) > 1 else 'sunday-games.gt','w').write('\n'.join(out)+'\n')
