import datetime,json,math,re,sys
def rows(p):
    out=[]
    for line in open(p):
        line=line.strip()
        i=line.find('{')
        if i<0: continue
        try: out.append(json.loads(line[i:]))
        except Exception: pass
    return out

# Same rules as src/clean.ts: keep what's usable and drop what isn't, so one slip can't break the app.
# Anything dropped is named on stderr. News keeps its own `summary` (2-3 sentences) and `why` (why it matters):
# a story with a summary opens in the app before the link.
VIDEO=(('id','title','url'),('channel','ago','tint'),('views','perHour','outlier'))
SECTIONS={ # required, other text, numbers
    'news':(('title',),('url','source','date','cat','summary','why'),()),
    'papers':(('title',),('summary','url'),()),
    'x':(('text',),('name','handle','date','url','views','via'),()),
    'competitors':VIDEO,'takingOff':VIDEO,
    'hn':(('title',),('url','discuss'),('points','comments')),
    'launches':(('name',),('desc','url'),()),
    'openModels':(('name',),('org','country','cc','date','size','license','kind','why','url'),()),
    'reads':(('title',),('source','summary','url'),()),
}
def warn(*a): print('dropped:',*a,file=sys.stderr)
def is_text(v): return isinstance(v,str) and bool(v.strip())
def is_num(v): return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
def clean(o,spec,where):
    need,texts,nums=spec
    if not isinstance(o,dict): return warn(where,'is not an object')
    o=dict(o)
    for k in need+texts:
        if k not in o: continue
        if is_num(o[k]): o[k]=str(o[k])
        elif not is_text(o[k]):
            if o[k] is not None and o[k]!='': warn(where,k)
            del o[k]
    for k in nums:
        if k in o and not is_num(o[k]):
            try: o[k]=float(o[k]); assert is_num(o[k])
            except Exception: warn(where,k); del o[k]
    miss=[k for k in need if k not in o]
    return warn(where,'has no',', '.join(miss)) if miss else o
def listed(v,spec,where):
    if not isinstance(v,list): return warn(where,'is not a list') or []
    return [y for y in (clean(x,spec,f'{where}[{i}]') for i,x in enumerate(v)) if y]
def clean_day(d):
    date=d.get('date') if isinstance(d,dict) else None
    try: assert re.fullmatch(r'\d{4}-\d\d-\d\d',date); datetime.date.fromisoformat(date)
    except Exception: return warn('day without a real date',repr(date))
    d={k:v for k,v in d.items() if k!='thumbs'}
    for k,spec in SECTIONS.items():
        if k in d: d[k]=listed(d[k],spec,f'{date} {k}')
    for k in ('terms','tips'):
        if k in d: d[k]=[t for t in d[k] if is_text(t)] if isinstance(d[k],list) else []
    for k in ('headline','updatedAt'):
        if k in d and not is_text(d[k]): warn(date,k); del d[k]
    if 'updatedAt' in d:
        try: datetime.datetime.fromisoformat(d['updatedAt'].replace('Z','+00:00'))
        except ValueError: warn(date,'updatedAt'); del d['updatedAt']
    return d
def table(rs,need,keys,where):
    out={}
    for r in rs:
        o=r.get('data')
        o={k:o.get(k) for k in keys if o.get(k) is not None} if isinstance(o,dict) else None
        o=clean(o,(need,tuple(k for k in keys if k not in need and k!='order'),('order',)),f"{where} {r.get('id')}")
        if o and is_text(r.get('id')): out[r['id']]=o
    return out

def main(days_f,gl_f,ev_f,out,tips_f=None):
    days=[d for d in (clean_day(r.get('data')) for r in rows(days_f)) if d]
    if not days: sys.exit('No usable day. The feed was left as it was.')
    days.sort(key=lambda d:d['date'],reverse=True)
    days=days[:14]
    gloss=table(rows(gl_f),('term',),('term','cat','simple','example'),'word')
    ev=[r['data'] for r in rows(ev_f) if r.get('id')=='maven' and isinstance(r.get('data'),dict)]
    events=dict(ev[0]) if ev else {'items':[]}
    events['items']=listed(events.get('items',[]),(('title','start','url'),('who','about'),('mins',)),'webinar')
    tips=table(rows(tips_f),('tool','title'),('tool','kind','plan','title','how','try','why','source','url','added','order'),'tip') if tips_f else {}
    feed={'version':1,'generatedAt':max(d.get('updatedAt','') for d in days),'days':days,'glossary':gloss,'events':events,'tips':tips}
    json.dump(feed,open(out,'w'),ensure_ascii=False,separators=(',',':'))
    print(len(tips),len(days),[d['date'] for d in days],len(gloss),len(feed['events'].get('items',[])))

if __name__=='__main__': main(*sys.argv[1:6])
