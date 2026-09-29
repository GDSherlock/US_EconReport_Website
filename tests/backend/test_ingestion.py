"""All numeric examples in this module are synthetic fixtures, not macro data."""
import unittest
from datetime import date

class IngestionTest(unittest.TestCase):
    def test_period_changes_do_not_bridge_missing_months(self):
        from backend.ingestion import transform
        mapping={'frequency':'monthly','transform':'yoy','scale':1}
        points=[{'period':'2024-01','value':100,'status':'observed'}, {'period':'2025-01','value':110,'status':'provisional'}, {'period':'2025-03','value':120,'status':'observed'}]
        result=transform(points,mapping)
        self.assertAlmostEqual(result[0]['value'],10)
        self.assertEqual(result[0]['status'],'provisional')
        self.assertEqual(len(result),1)

    def test_legacy_history_is_retained_and_api_revisions_are_idempotent(self):
        from backend.ingestion import build_update
        existing={'seriesId':'test','sources':{'old':{'label':'Excel'},'api':{'provider':'bls','mappingId':'test'}},'points':[
            {'period':'2025-01','value':1,'status':'observed','sourceRef':'old','sourcePublishedAt':None},
            {'period':'2025-02','value':2,'status':'provisional','sourceRef':'api','sourcePublishedAt':None}]}
        incoming=[{'period':'2025-01','value':9,'status':'observed'}, {'period':'2025-02','value':3,'status':'observed'}, {'period':'2025-03','value':4,'status':'observed'}]
        mapping={'id':'test','provider':'bls'}
        source={'provider':'bls','mappingId':'test','label':'BLS'}
        update,stats=build_update(existing,incoming,mapping,'new',source)
        self.assertEqual([p['period'] for p in update['points']],['2025-02','2025-03'])
        self.assertEqual(stats['legacyConflicts'],1)
        existing['points']=[existing['points'][0]]+update['points'];existing['sources']['new']=source
        retry,stats=build_update(existing,incoming,mapping,'retry',source)
        self.assertIsNone(retry)

    def test_parsers_reject_errors_and_skip_annual_bls_average(self):
        from backend.providers.clients import parse_bls, parse_bea, ProviderError
        payload={'status':'REQUEST_SUCCEEDED','Results':{'series':[{'seriesID':'TEST','data':[{'year':'2025','period':'M13','value':'99'},{'year':'2025','period':'M01','value':'1,000','footnotes':[{'code':'P','text':'Preliminary'}]}]}]}}
        result=parse_bls(payload,'TEST')
        self.assertEqual(result,[{'period':'2025-01','value':1000.0,'status':'provisional'}])
        with self.assertRaises(ProviderError):parse_bls({'status':'REQUEST_NOT_PROCESSED'},'TEST')
        with self.assertRaises(ProviderError):parse_bea({'BEAAPI':{'Results':{'Error':{'APIErrorCode':'1'}}}},{'line':'1'})

    def test_nyfed_revision_and_dates(self):
        from backend.providers.clients import parse_nyfed
        p={'refRates':[{'effectiveDate':'2025-01-03','type':'SOFR','percentRate':4.1,'revisionIndicator':'Y'}]}
        self.assertEqual(parse_nyfed(p)[0]['period'],'2025-01-03')
        self.assertEqual(parse_nyfed(p)[0]['value'],4.1)

    def test_secrets_never_appear_in_transport_errors(self):
        import httpx
        from backend.providers.clients import Transport, ProviderError
        def respond(request):return httpx.Response(400,json={'error':'secret-value'},request=request)
        with httpx.Client(transport=httpx.MockTransport(respond)) as client:
            transport=Transport(client=client,delay=0)
            with self.assertRaises(ProviderError) as context:
                transport.request('fred','GET','https://api.stlouisfed.org/fred/series',params={'api_key':'secret-value'})
            self.assertNotIn('secret-value',str(context.exception))

class IngestionSafetyTest(unittest.TestCase):
    """Synthetic fixtures exercise corruption, revisions and provider failures."""
    def test_bundesbank_csv_requires_exact_series_daily_percent_units(self):
        import httpx
        from backend.providers.clients import Clients, Transport, parse_bundesbank, ProviderError
        key='D.REN.EUR.A630.000000WT1010.A'
        header='BBK_ID;BBK_STD_FREQ;BBK_UNIT;BBK_UNIT_MULT;TIME_PERIOD;OBS_VALUE\n'
        row=f'BBSSY.{key};D;PROZENT;0;2025-01-02;2.34\n'
        self.assertEqual(parse_bundesbank('\ufeff'+header+row,key),[{'period':'2025-01-02','value':2.34,'status':'observed'}])
        for bad in (row.replace('PROZENT','EUR'),row.replace(key,'D.REN.EUR.A000.000000WT0000.A'),row.replace('2025-01-02','bad-date')):
            with self.assertRaises(ProviderError): parse_bundesbank(header+bad,key)
        def respond(request):
            self.assertEqual(request.url.host,'api.statistiken.bundesbank.de')
            self.assertEqual(request.url.params['startPeriod'],'2025-01-01')
            return httpx.Response(200,text=header+row,request=request)
        with httpx.Client(transport=httpx.MockTransport(respond)) as client:
            result=Clients(Transport(client,delay=0)).fetch({'provider':'bundesbank','series':key},date(2025,1,1),date(2025,1,3))
        self.assertEqual(result[0]['value'],2.34)

    def test_treasury_real_and_nominal_fields_and_null(self):
        from backend.providers.clients import parse_treasury, ProviderError
        xml='''<feed xmlns:m="http://schemas.microsoft.com/ado/2007/08/dataservices/metadata" xmlns:d="http://schemas.microsoft.com/ado/2007/08/dataservices"><entry><m:properties><d:NEW_DATE>2025-01-02T00:00:00</d:NEW_DATE><d:BC_2MONTH>1.23</d:BC_2MONTH><d:TC_5YEAR m:null="true" /></m:properties></entry></feed>'''
        self.assertEqual(parse_treasury(xml,'BC_2MONTH')[0]['value'],1.23)
        self.assertEqual(parse_treasury(xml,'TC_5YEAR')[0]['status'],'missing')
        with self.assertRaises(ProviderError):parse_treasury(xml,'UNKNOWN')
        with self.assertRaises(ProviderError):parse_treasury('<html/>','BC_2MONTH')

    def test_bea_validates_units_and_errors_at_both_levels(self):
        from backend.providers.clients import parse_bea, ProviderError
        row={'LineNumber':'1','TimePeriod':'2025Q1','DataValue':'1,234','UNIT_MULT':'6'}
        payload={'BEAAPI':{'Results':{'Data':[row]}}}
        self.assertEqual(parse_bea(payload,{'line':'1','beaMetadata':{'UNIT_MULT':'6'}})[0]['period'],'2025-Q1')
        with self.assertRaises(ProviderError):parse_bea(payload,{'line':'1','beaMetadata':{'UNIT_MULT':'9'}})
        with self.assertRaises(ProviderError):parse_bea({'BEAAPI':{'Error':{'APIErrorCode':'1'}}},{'line':'1'})
        with self.assertRaises(ProviderError):parse_bea({'BEAAPI':{'Results':[{'Error':{'APIErrorCode':'1'}}]}},{'line':'1'})

    def test_missing_and_nonfinite_are_not_observations(self):
        from backend.providers.clients import number, unique, ProviderError
        for value in ['.', '-', '(NA)', None]:self.assertIsNone(number(value))
        for value in ['NaN','Infinity','not a number']:
            with self.assertRaises(ProviderError):number(value)
        with self.assertRaises(ProviderError):unique([{'period':'2025-01','value':1},{'period':'2025-01','value':2}])

    def test_growth_uses_calendar_and_provisional_operands(self):
        from backend.ingestion import transform
        ps=[{'period':f'2025-{m:02d}','value':v,'status':s} for m,v,s in [(1,100,'observed'),(2,None,'missing'),(3,120,'provisional'),(4,130,'observed')]]
        out=transform(ps,{'frequency':'monthly','transform':'mom'})
        self.assertEqual(out[0]['status'],'missing')
        self.assertEqual(out[1]['status'],'missing')
        self.assertEqual(out[2]['status'],'provisional')
        q=[{'period':'2024-Q1','value':100,'status':'observed'},{'period':'2025-Q1','value':110,'status':'observed'}]
        self.assertAlmostEqual(transform(q,{'frequency':'quarterly','transform':'yoy'})[0]['value'],10)
        self.assertEqual(transform(ps,{'frequency':'monthly','transform':'diff3'})[0]['status'],'missing')

    def test_mapping_change_and_withdrawal_quarantine(self):
        from backend.ingestion import build_update
        m={'id':'test','provider':'fred'}
        old={'points':[{'period':'2025-01','value':1,'status':'observed','sourceRef':'api'}],
             'sources':{'api':{'provider':'fred','mappingId':'test','mappingHash':'old'}}}
        source={'provider':'fred','mappingId':'test','mappingHash':'new'}
        update,stats=build_update(old,[{'period':'2025-01','value':2,'status':'observed'}],m,'new',source)
        self.assertIsNone(update);self.assertEqual(stats['legacyConflicts'],1)
        source['mappingHash']='old'
        update,stats=build_update(old,[{'period':'2025-01','value':None,'status':'missing'}],m,'new',source)
        self.assertIsNone(update);self.assertEqual(stats['quarantined'][0]['reason'],'official-value-withdrawal')
        update,stats=build_update(old,[{'period':'2024-12','value':1,'status':'observed'}],m,'new',source)
        self.assertIsNone(update);self.assertEqual(stats['quarantined'][0]['reason'],'historical-gap-not-backfilled')

    def test_transport_retries_but_does_not_follow_redirects_or_leak_body(self):
        import httpx
        from unittest.mock import patch
        from backend.providers.clients import Transport, ProviderError
        calls=[]
        def respond(request):
            calls.append(1)
            return httpx.Response(429 if len(calls)==1 else 200,json={'ok':True},request=request)
        with httpx.Client(transport=httpx.MockTransport(respond)) as client, patch('backend.providers.clients.time.sleep'):
            self.assertEqual(Transport(client,delay=0).json('bea','GET','https://apps.bea.gov/api/data/'),{'ok':True})
        self.assertEqual(len(calls),2)
        with httpx.Client(transport=httpx.MockTransport(lambda r:httpx.Response(302,headers={'Location':'https://other.invalid/?key=SECRET'},request=r))) as client:
            with self.assertRaises(ProviderError) as error:Transport(client,delay=0).request('bea','GET','https://apps.bea.gov/api/data/')
            self.assertNotIn('SECRET',str(error.exception))

    def test_manifest_identity_and_provider_scope(self):
        from backend.ingestion import read_current, load_mappings, ROOT
        _,series=read_current(ROOT/'src/data/macro')
        mappings=load_mappings(series,['fred','bls','bea','nyfed','treasury'])
        self.assertEqual(len(mappings),109)
        self.assertEqual({m['provider'] for m in mappings},{'fred','bls','bea','nyfed','treasury'})
        self.assertNotIn('ois',[m['id'] for m in mappings])
        self.assertNotIn('sofr',[m['id'] for m in mappings])
        self.assertEqual(next(m for m in mappings if m['id']=='treasury-2m')['field'],'BC_2MONTH')
        series['tga']['unit']='wrong'
        from backend.providers.clients import ProviderError
        with self.assertRaises(ProviderError):load_mappings(series)

    def test_future_points_filtered_and_provider_failure_aborts_batch(self):
        from unittest.mock import patch
        from backend.ingestion import make_batch
        from backend.providers.clients import ProviderError
        mapping={'id':'test','provider':'fred','version':1,'frequency':'monthly','transform':'identity'}
        old={'seriesId':'test','points':[{'period':'2025-01','value':1,'status':'observed','sourceRef':'old'}],'sources':{'old':{}}}
        class Fake:
            def key(self,p):return 'unused'
            def prefetch_bls(self,*args):pass
            def fetch(self,*args):return [{'period':p,'value':1,'status':s} for p,s in [('2025-01','observed'),('2025-02','observed'),('2025-03','observed'),('2025-04','provisional')]]
        with patch('backend.ingestion.read_current',return_value=({'releaseId':'old'}, {'test':old})), patch('backend.ingestion.load_mappings',return_value=[mapping]):
            b,_=make_batch(None,'new',date(2024,1,1),date(2025,3,15),Fake())
            self.assertEqual([p['period'] for p in b['updates'][0]['points']],['2025-02'])
            with patch.object(Fake,'fetch',side_effect=ProviderError('safe error')):
                with self.assertRaises(ProviderError):make_batch(None,'new',date(2024,1,1),date(2025,3,15),Fake())

class IngestionIntegrationTest(unittest.TestCase):
    def test_batch_to_sqlite_fastapi_and_static_export_preserves_history(self):
        import json, tempfile, subprocess
        from pathlib import Path
        from backend.ingestion import build_update
        from backend.store import migrate, export
        from backend.app import create_app
        from fastapi.testclient import TestClient
        # Deliberately synthetic values; only a private temporary snapshot is written.
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/'snapshots';root.mkdir()
            source={'label':'Synthetic fixture','locator':'unit test','retrievedAt':'2025-01-01','url':None}
            original={'seriesId':'sample','name':'Fixture','unit':'%','frequency':'monthly','adjustment':'sa','measure':'Synthetic fixture',
                      'sources':{'fixture':source},'points':[{'period':'2025-01','value':1,'status':'observed','sourceRef':'fixture','sourcePublishedAt':None}]}
            first={'releaseId':'fixture-original','sourceEdition':'test','newSeries':[original]}
            file=Path(tmp)/'batch.json';file.write_text(json.dumps(first))
            script="import fs from 'node:fs';import {prepareUpdate,writeUpdate} from './scripts/update-macro-data.mjs';const [root,batch]=process.argv.slice(1);writeUpdate(root,prepareUpdate(root,JSON.parse(fs.readFileSync(batch,'utf8'))));"
            subprocess.run(['node','--input-type=module','-e',script,str(root),str(file)],check=True,capture_output=True)
            old_bytes={str(p.relative_to(root)):p.read_bytes() for p in root.rglob('*.json') if p.name!='current.json'}
            mapping={'id':'sample','provider':'bls'}
            api_source={**source,'label':'BLS','provider':'bls','mappingId':'sample'}
            update,stats=build_update(original,[{'period':'2025-01','value':99,'status':'observed'}, {'period':'2025-02','value':2,'status':'provisional'}],mapping,'api',api_source)
            self.assertEqual(stats['legacyConflicts'],1)
            second={'releaseId':'fixture-updated','sourceEdition':'test','expectedParentReleaseId':'fixture-original','updates':[update]}
            file.write_text(json.dumps(second))
            subprocess.run(['node','--input-type=module','-e',script,str(root),str(file)],check=True,capture_output=True)
            for name,raw in old_bytes.items():self.assertEqual((root/name).read_bytes(),raw)
            db=Path(tmp)/'macro.db';out=Path(tmp)/'export';migrate(root,db);export(db,out)
            with TestClient(create_app(db)) as client:
                self.assertEqual(client.get('/api/releases/latest').json()['releaseId'],'fixture-updated')
                latest=client.get('/api/series/sample').json()
                self.assertEqual(latest['points'][-1]['value'],2)
                self.assertEqual(client.get('/api/series/sample?release_id=fixture-original').json(),original)
            for p in root.rglob('*.json'):self.assertEqual(p.read_bytes(),(out/p.relative_to(root)).read_bytes())
            again,_=build_update(latest,[{'period':'2025-02','value':2,'status':'provisional'}],mapping,'another',api_source)
            self.assertIsNone(again)
            second['releaseId']='fixture-stale';file.write_text(json.dumps(second))
            stale=subprocess.run(['node','--input-type=module','-e',script,str(root),str(file)],capture_output=True,text=True)
            self.assertNotEqual(stale.returncode,0);self.assertIn('Current release changed',stale.stderr)
