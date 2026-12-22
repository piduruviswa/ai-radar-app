import json,sys
def rows(p):
    out=[]
    for line in open(p):
        line=line.strip()
        i=line.find('{')
        if i<0: continue
        try: out.append(json.loads(line[i:]))
        except Exception: pass
    return out
days_f,gl_f,ev_f,out=sys.argv[1:5]
tips_f=sys.argv[5] if len(sys.argv)>5 else None
days=[dict(r['data']) for r in rows(days_f)]
for d in days: d.pop('thumbs',None)
days.sort(key=lambda d:d.get('date',''),reverse=True)
days=days[:14]
used=set(t for d in days for t in d.get('terms',[]))
gloss={r['id']:{k:r['data'].get(k) for k in ('term','cat','simple','example')} for r in rows(gl_f)}
ev=[r['data'] for r in rows(ev_f) if r['id']=='maven']
TK=('tool','kind','plan','title','how','try','why','source','url','added','order')
tips={r['id']:{k:r['data'].get(k) for k in TK if r['data'].get(k) is not None} for r in rows(tips_f)} if tips_f else {}
feed={'version':1,'generatedAt':max(d.get('updatedAt','') for d in days),'days':days,'glossary':gloss,'events':ev[0] if ev else {'items':[]},'tips':tips}
json.dump(feed,open(out,'w'),ensure_ascii=False,separators=(',',':'))
print(len(tips),len(days),[d['date'] for d in days],len(gloss),len(feed['events'].get('items',[])))
