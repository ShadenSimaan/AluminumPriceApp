import pymupdf, sys
def segs(p):
    out=[]
    for dr in p.get_drawings():
        for it in dr["items"]:
            if it[0]=="l": out.append((it[1],it[2]))
            elif it[0]=="re":
                r=it[1]; out+= [((r.x0,r.y0),(r.x1,r.y0)),((r.x1,r.y0),(r.x1,r.y1)),((r.x1,r.y1),(r.x0,r.y1)),((r.x0,r.y1),(r.x0,r.y0))]
            elif it[0]=="qu":
                q=it[1]; pts=[q.ul,q.ur,q.lr,q.ll]; out+=[(pts[i],pts[(i+1)%4]) for i in range(4)]
    return [((a[0],a[1]),(b[0],b[1])) if not hasattr(a,'x') else ((a.x,a.y),(b.x,b.y)) for a,b in out]
def shape_at(sg, cx, cy, xmin, xmax):
    """Outline around a formula centred at (cx,cy): returns code like '45b|45b', '90|90'."""
    near=[s for s in sg if min(s[0][1],s[1][1])<=cy+9 and max(s[0][1],s[1][1])>=cy-9 and xmin<=min(s[0][0],s[1][0]) and max(s[0][0],s[1][0])<=xmax]
    left=[s for s in near if max(s[0][0],s[1][0])<cx and abs(s[0][1]-s[1][1])>4]
    right=[s for s in near if min(s[0][0],s[1][0])>cx and abs(s[0][1]-s[1][1])>4]
    def end(cands, side):
        if not cands: return None
        s=max(cands,key=lambda s:abs(s[0][1]-s[1][1])) if side=="L" else max(cands,key=lambda s:abs(s[0][1]-s[1][1]))
        # pick the one closest to the text
        s=max(cands,key=lambda s:(s[0][0]+s[1][0])) if side=="L" else min(cands,key=lambda s:(s[0][0]+s[1][0]))
        (x1,y1),(x2,y2)=s
        if abs(x1-x2)<1.0: return "90"
        top,bot=(s[0],s[1]) if y1<y2 else (s[1],s[0])
        if side=="L": return "45b" if bot[0]<top[0] else "45t"
        return "45b" if bot[0]>top[0] else "45t"
    l=end(left,"L"); r=end(right,"R")
    return f"{l}|{r}" if l and r else None
if __name__=="__main__":
    d=pymupdf.open(sys.argv[1]); p=d[int(sys.argv[2])-1]; sg=segs(p)
    for w in p.get_text("words"):
        if any(c in w[4] for c in "FSGHWhw") and any(ch.isdigit() for ch in w[4]) or w[4] in ("Fw","Fh"):
            cx=(w[0]+w[2])/2; cy=(w[1]+w[3])/2
            print(w[4], shape_at(sg,cx,cy,cx-90,cx+90))
