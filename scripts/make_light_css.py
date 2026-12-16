"""홈 · 사업 KPI · 업데이트 분석 화면을 흰 배경으로 바꾸는 docs/pm-dashboard/light.css 를 만든다.

사용법:  python scripts/make_light_css.py
원래 어두운 CSS 규칙에서 색만 골라 밝은 색으로 바꿔 같은 화면에만 덮어쓴다. 원래 CSS를 고친 뒤 다시 돌리면 된다.
"""
import re,colorsys,sys
from pathlib import Path
D=str(Path(__file__).resolve().parent.parent/'docs'/'pm-dashboard')+'/'
FILES=['style.css','biz.css','kpi.css','focus.css','war.css','sim.css','val.css','aid.css']
S=':is(#view-lounge,#view-biz,#view-overview)'
def hex2rgb(h):
    h=h.lstrip('#')
    if len(h)==3: h=''.join(c*2 for c in h)
    return tuple(int(h[i:i+2],16) for i in (0,2,4))
def lum(r,g,b): return (0.2126*r+0.7152*g+0.0722*b)/255
def rgb2hex(r,g,b): return '#%02x%02x%02x'%(round(r),round(g),round(b))
def text_color(r,g,b):
    h,l,s=colorsys.rgb_to_hls(r/255,g/255,b/255)
    if max(r,g,b)-min(r,g,b)<70:  # grey/white text
        L=lum(r,g,b)
        return '#111827' if L>0.85 else '#374151' if L>0.7 else '#4b5563'
    # accent: darken for white bg
    l2=min(l,0.40); s2=max(s,0.55)
    r2,g2,b2=colorsys.hls_to_rgb(h,l2,s2); return rgb2hex(r2*255,g2*255,b2*255)
def bg_color(r,g,b):
    L=lum(r,g,b)
    if L<0.12: return '#ffffff'
    if L<0.3: return '#eef0f3'
    return None
TOK=re.compile(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*[.\d]+\s*)?\)')
def conv_tok(t,kind):
    if t.startswith('#'): r,g,b=hex2rgb(t); a=None
    else:
        nums=[float(x) for x in re.findall(r'[.\d]+',t)]; r,g,b=nums[:3]; a=nums[3] if len(nums)>3 else None
    if kind=='color':
        if a is not None and a<0.5 and lum(r,g,b)>0.8: return 'rgba(17,24,39,.55)'
        if lum(r,g,b)<0.25: return t
        c=text_color(r,g,b); return c
    if kind=='bg':
        if a is not None and a<1:
            if lum(r,g,b)>0.8: return 'rgba(17,24,39,%.3f)'%min(.08,a*0.7)
            if lum(r,g,b)<0.15: return 'rgba(17,24,39,%.3f)'%(a*0.12)
            return t
        x=bg_color(r,g,b); return x or t
    if kind=='border':
        if lum(r,g,b)>0.8 and (a is None or a<0.5): return '#e6e8ec'
        if lum(r,g,b)<0.2: return '#e6e8ec'
        return t
    if kind=='shadow':
        if lum(r,g,b)>0.8: return 'rgba(17,24,39,.04)'
        return 'rgba(20,30,50,%.2f)'%(min(.12,(a or .2)*0.3))
    return t
def kind(prop):
    if prop in('color','fill','caret-color','-webkit-text-fill-color','stroke'): return 'color' if prop!='stroke' else 'border'
    if prop.startswith('background'): return 'bg'
    if prop.startswith('border') or prop.startswith('outline'): return 'border'
    if 'shadow' in prop: return 'shadow'
    return None
def scope(sel):
    out=[]
    for s in sel.split(','):
        s=s.strip()
        if not s or s.startswith(':root') or s in('body','html','*') or s.startswith('body') or s.startswith('.app') or s.startswith('.side') or s.startswith('nav') or '#view-office' in s or re.search(r'\.(lbwrap|lban|lbkpi|lbtx|lbeye|lbseason|lbimg)\b',s) or s.startswith('@'): continue
        m=re.match(r'(#view-(lounge|biz|overview))(.*)',s)
        if m: out.append(s if True else s); continue
        if s.startswith('#view-'): continue
        out.append(f'{S} {s}')
    return ', '.join(out)
def rules(css):
    css=re.sub(r'/\*.*?\*/','',css,flags=re.S)
    i=0;n=len(css)
    while i<n:
        j=css.find('{',i)
        if j<0: break
        sel=css[i:j].strip()
        if sel.startswith('@media') or sel.startswith('@supports'):
            depth=1;k=j+1
            while depth and k<n:
                if css[k]=='{':depth+=1
                elif css[k]=='}':depth-=1
                k+=1
            inner=css[j+1:k-1]
            yield ('@',sel,list(rules(inner))); i=k; continue
        k=css.find('}',j); body=css[j+1:k]; i=k+1
        if sel.startswith('@'): continue
        yield (sel,body)
def convert(rs):
    out=[]
    for r in rs:
        if r[0]=='@':
            inner=convert(r[2])
            if inner: out.append(r[1]+'{'+''.join(inner)+'}')
            continue
        sel,body=r
        sc=scope(sel)
        if not sc: continue
        decls=[]
        for d in body.split(';'):
            if ':' not in d: continue
            p,v=d.split(':',1); p=p.strip().lower(); v=v.strip()
            kd=kind(p)
            if not kd or 'var(' in v and not TOK.search(v): continue
            if not TOK.search(v): continue
            nv=TOK.sub(lambda m:conv_tok(m.group(0),kd),v)
            if nv!=v: decls.append(f'{p}:{nv}')
        if decls: out.append(sc+'{'+';'.join(decls)+'}')
    return out
res=['/* scripts/make_light_css.py 가 만듦. 직접 고치지 말 것. 홈 · 사업 KPI · 업데이트 분석을 흰 배경으로 덮어씀 */',
 f'{S}{{--bg:#f4f5f7;--glass:#fff;--glass2:#fff;--line:#e6e8ec;--line2:#d5d9e0;--tx:#111827;--mu:#4b5563;--acc:#b7791f;--up:#2563eb;--dn:#dc2626;--ok:#16a34a;--stale:#b45309;--bad:#dc2626;color-scheme:light;color:#111827;background:#f4f5f7;border-radius:22px;padding:18px}}',
 f'{S} :is(.panel,.card,.hero,.tile,.nums div,.kpis div){{background:#fff;border-color:#e6e8ec;box-shadow:0 1px 2px rgba(20,30,50,.04);backdrop-filter:none;-webkit-backdrop-filter:none}}']
res.append(f'{S} [stroke="#e6e9ef"]{{stroke:#374151}} {S} [fill="#e6e9ef"],{S} [fill="#e9edf3"]{{fill:#4b5563}} {S} text[style*="e6e9ef"]{{fill:#374151 !important}} {S} [stroke="#2a303b"]{{stroke:#e6e8ec}} {S} :is([stroke="#0d1118"],[stroke="#0b0f17"]){{stroke:#fff}}')
res.append(f'{S} .lbwrap *:not(.lbtn){{color:#fff!important}} {S} .lbwrap :is(.lkl,.lins b,.lbeye){{color:#cfe0f5!important}}')
for f in FILES:
    res.append(f'/* from {f} */')
    res+=convert(list(rules(open(D+f).read())))
open(D+'light.css','w').write('\n'.join(res)+'\n')
print(len(res))
