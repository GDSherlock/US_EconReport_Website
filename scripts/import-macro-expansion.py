"""Read-only, explicitly mapped workbook expansion. Writes a batch and audit, never the source or repo releases."""
import argparse, datetime as dt, hashlib, json, math
from pathlib import Path
import openpyxl

ROOT=Path(__file__).resolve().parents[1]
def index(column):return openpyxl.utils.column_index_from_string(column)-1
def finite(value):return isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)
def period(date,frequency):
 if frequency=='annual':return date.strftime('%Y')
 if frequency=='monthly':return date.strftime('%Y-%m')
 if frequency=='quarterly':return f'{date.year}-Q{(date.month-1)//3+1}'
 return date.date().isoformat()
def next_period(value,frequency):
 if frequency=='annual':return str(int(value)+1)
 if frequency=='monthly':
  y,m=map(int,value.split('-'));return f'{y+(m==12):04d}-{m%12+1:02d}'
 if frequency=='quarterly':
  y,q=int(value[:4]),int(value[-1]);return f'{y+(q==4):04d}-Q{q%4+1}'
 return (dt.date.fromisoformat(value)+dt.timedelta(days=7)).isoformat()
def extract_series(rows,m,edition,digest,formula_rows=None):
 if m['unit'] in ('待确认','unknown',''):raise ValueError('Unknown unit: '+m['seriesId'])
 col,row=openpyxl.utils.cell.coordinate_from_string(m['headerCell']);actual=rows[row-1][index(col)]
 if actual!=m['expectedHeader']:raise ValueError('Header mismatch: '+m['seriesId'])
 dc,vc=index(m['dateColumn']),index(m['valueColumn']);points={};audit={'seriesId':m['seriesId'],'quarantined':[],'invalidCount':0,'exactDuplicates':0,'formulaCount':0,'gapCount':0}
 if row<len(rows) and rows[row][dc]=='频率':
  expected={'monthly':'月','quarterly':'季','weekly':'周','daily':'日','annual':'年度'}[m['frequency']]
  if rows[row][vc]!=expected:raise ValueError('Frequency mismatch: '+m['seriesId'])
 for ri in range(m['startRow']-1,len(rows)):
  r=rows[ri];date,value=r[dc],r[vc]
  if not isinstance(date,dt.datetime):continue
  cell=f'{m["valueColumn"]}{ri+1}'
  if date.date().isoformat()>edition:
   if value is not None:audit['quarantined'].append({'cell':cell,'date':date.date().isoformat(),'value':value,'reason':'after source edition'})
   continue
  if formula_rows and isinstance(formula_rows[ri][vc],str) and formula_rows[ri][vc].startswith('='):audit['formulaCount']+=1
  if value is not None and not finite(value):audit['invalidCount']+=1;value=None
  key=period(date,m['frequency'])
  if key in points:
   if points[key]['value']!=value:raise ValueError(f'Conflicting period {m["seriesId"]}: {key}')
   audit['exactDuplicates']+=1;continue
  points[key]={'period':key,'value':value,'status':'missing' if value is None else 'observed','sourceRef':'workbook','sourcePublishedAt':None}
 ordered=sorted(points)
 while ordered and points[ordered[0]]['value'] is None:del points[ordered.pop(0)]
 while ordered and points[ordered[-1]]['value'] is None:del points[ordered.pop()]
 if not ordered:raise ValueError('No numeric observations: '+m['seriesId'])
 if m['frequency']!='daily':
  for left,right in zip(ordered,ordered[1:]):
   # Weekly source calendars can change weekday. Never invent a second calendar.
   if m['frequency']=='weekly' and (dt.date.fromisoformat(right)-dt.date.fromisoformat(left)).days%7:
    audit.setdefault('calendarChanges',[]).append([left,right]);continue
   cursor=next_period(left,m['frequency'])
   while cursor<right:
    points[cursor]={'period':cursor,'value':None,'status':'missing','sourceRef':'workbook','sourcePublishedAt':None};audit['gapCount']+=1
    cursor=next_period(cursor,m['frequency'])
 source={'label':'Wind、Bloomberg','locator':f'{m["sheet"]}!{m["dateColumn"]}{m["startRow"]}:{m["valueColumn"]}{len(rows)}; header {m["headerCell"]}','retrievedAt':m.get('reviewedAt',dt.date.today().isoformat()),'fileSha256':digest,'url':None,'sourceEdition':edition,'originalHeader':m['expectedHeader'],'unitEvidence':m.get('unitEvidence','Explicit mapping; see coverage register')}
 s={k:m[k] for k in ['seriesId','name','unit','frequency','adjustment']}
 source_derived=m['seriesId'] in ['payroll-change-3m-average','nondefense-shipments-minus-inventory','credit-aaa-spread','credit-bb-spread']
 s.update(measure=m['expectedHeader'],dataKind='source-derived' if source_derived else 'workbook-calculated' if audit['formulaCount'] else 'source-observation',sources={'workbook':source},points=[points[p] for p in sorted(points)])
 valid=[p for p in s['points'] if p['value'] is not None]
 audit.update(observations=len(valid),missing=len(s['points'])-len(valid),first=valid[0]['period'],last=valid[-1]['period'],minimum=min(p['value'] for p in valid),maximum=max(p['value'] for p in valid))
 return s,audit

def compare_points(existing,candidate):
 a={p['period']:p['value'] for p in existing};b={p['period']:p['value'] for p in candidate}
 conflicts=[]
 for p in sorted(a.keys()&b.keys()):
  x,y=a[p],b[p]
  equal=x is None and y is None or x is not None and y is not None and math.isclose(x,y,rel_tol=1e-10,abs_tol=1e-8)
  if not equal:conflicts.append({'period':p,'existing':x,'candidate':y})
 return {'overlapCount':len(a.keys()&b.keys()),'conflictCount':len(conflicts),'conflicts':conflicts,'candidateOnlyCount':len(b.keys()-a.keys()),'existingOnlyCount':len(a.keys()-b.keys())}

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--input',required=True);parser.add_argument('--out',required=True);parser.add_argument('--map',default=str(ROOT/'scripts/macro-expansion-map.json'));args=parser.parse_args()
 config=json.loads(Path(args.map).read_text());digest=hashlib.sha256(Path(args.input).read_bytes()).hexdigest()
 if digest!=config['sourceFileSha256']:raise ValueError('Source hash changed; review mapping before ingestion')
 data=openpyxl.load_workbook(args.input,read_only=True,data_only=True);formulas=openpyxl.load_workbook(args.input,read_only=True,data_only=False)
 sheets={s.title:list(s.values) for s in data};formula_sheets={s.title:list(s.values) for s in formulas}
 base=ROOT/'src/data/macro';parent=json.loads((base/'releases'/f'{config["parentReleaseId"]}.json').read_text());existing={sid:json.loads((base/ref['path']).read_text()) for sid,ref in parent['series'].items()}
 for entry in config['series']:entry['reviewedAt']=config['reviewedAt']
 audit={'sourceFileSha256':digest,'sourceEdition':config['sourceEdition'],'existingRelease':parent['releaseId'],'series':[],'aliases':[],'excluded':[],'unavailable':config['unavailable'],'conflicts':[{'seriesId':'ois','period':'2026-09-04','history':{'cell':'流动性SOFR-OIS!C8','value':3.8092},'summary':{'cell':'流动性SOFR-OIS!H3','value':3.65245},'reportValue':3.7933,'decision':'Unresolved; no historical revision authorized'}]}
 new=[];quarantine=[]
 for m in config['series']:
  if m['decision'] not in ['import','reuse','alias']:
   audit['excluded'].append({k:m.get(k) for k in ['id','sheet','header','name','decision','reason']})
   if m['decision']=='quarantine':
    rows=sheets[m['sheet']];dc,vc=index(m['dateColumn']),index(m['valueColumn'])
    raw=[{'cell':f'{m["valueColumn"]}{n+1}','date':r[dc].date().isoformat(),'value':r[vc]} for n,r in enumerate(rows) if isinstance(r[dc],dt.datetime) and finite(r[vc])]
    quarantine.append({'candidateSeriesId':m['seriesId'],'sheet':m['sheet'],'headerCell':m['headerCell'],'originalHeader':m['expectedHeader'],'unit':None,'reason':m['reason'],'rawObservations':raw})
   continue
  if m['decision']=='alias':continue
  s,a=extract_series(sheets[m['sheet']],m,config['sourceEdition'],digest,formula_sheets[m['sheet']])
  a.update(sheet=m['sheet'],header=m['headerCell'],decision=m['decision'])
  if m['decision']=='reuse':
   # Gap normalization is audited, never silently applied to an existing object.
   a['comparison']=compare_points(existing[s['seriesId']]['points'],s['points'])
  else:
   if s['seriesId'] in existing:raise ValueError('Duplicate seriesId '+s['seriesId'])
   existing[s['seriesId']]=s;new.append(s)
  audit['series'].append(a)
 for m in config['series']:
  if m['decision']!='alias':continue
  s,a=extract_series(sheets[m['sheet']],m,config['sourceEdition'],digest,formula_sheets[m['sheet']])
  a.update(sheet=m['sheet'],header=m['headerCell'],comparison=compare_points(existing[m['seriesId']]['points'],s['points']),decision='alias comparison only; never overwrite canonical observations')
  audit['aliases'].append(a)
 out=Path(args.out);out.parent.mkdir(parents=True,exist_ok=True)
 batch={'releaseId':config['releaseId'],'sourceEdition':config['sourceEdition'],'newSeries':new,'updates':[],'chartDefinitions':[]}
 out.write_text(json.dumps(batch,ensure_ascii=False)+'\n');out.with_suffix('.audit.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2)+'\n')
 out.with_suffix('.quarantine.json').write_text(json.dumps({'sourceFileSha256':digest,'sourceEdition':config['sourceEdition'],'unitUnconfirmed':quarantine},ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({'newSeries':len(new),'reuse':len(parent['series']),'aliases':len(audit['aliases']),'quarantinedFutureObservations':sum(len(a['quarantined']) for a in audit['series']),'aliasConflicts':[(a['seriesId'],a['comparison']['conflictCount']) for a in audit['aliases'] if a['comparison']['conflictCount']]},ensure_ascii=False))
if __name__=='__main__':main()
