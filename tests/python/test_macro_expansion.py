import importlib.util, unittest, datetime as dt
from pathlib import Path
spec=importlib.util.spec_from_file_location('expansion',Path(__file__).parents[2]/'scripts/import-macro-expansion.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class ExtractionTests(unittest.TestCase):
 def config(self):return dict(seriesId='test',name='Test',nameEn='Test',unit='%',frequency='monthly',adjustment='sa',sheet='Test',headerCell='B1',expectedHeader='Rate',dateColumn='A',valueColumn='B',startRow=2)
 def test_future_and_internal_gap(self):
  rows=[['Date','Rate'],[dt.datetime(2026,9,30),9],[dt.datetime(2026,8,31),3],[dt.datetime(2026,6,30),1]]
  series,audit=m.extract_series(rows,self.config(),'2026-09-11','a'*64)
  self.assertEqual([p['value'] for p in series['points']],[1,None,3])
  self.assertEqual(audit['quarantined'][0]['date'],'2026-09-30')
 def test_weekday_change_does_not_invent_a_parallel_calendar(self):
  config=self.config();config['frequency']='weekly'
  rows=[['Date','Rate'],[dt.datetime(2026,8,21),1],[dt.datetime(2026,8,30),2],[dt.datetime(2026,9,6),3]]
  series,audit=m.extract_series(rows,config,'2026-09-11','a'*64)
  self.assertEqual(len(series['points']),3)
  self.assertEqual(len(audit['calendarChanges']),1)
 def test_conflicting_period_fails(self):
  rows=[['Date','Rate'],[dt.datetime(2026,8,31),3],[dt.datetime(2026,8,1),4]]
  with self.assertRaisesRegex(ValueError,'Conflicting'):m.extract_series(rows,self.config(),'2026-09-11','a'*64)
 def test_unknown_units_and_headers_fail(self):
  rows=[['Date','Rate'],[dt.datetime(2026,8,31),3]]
  config=self.config();config['unit']='待确认'
  with self.assertRaisesRegex(ValueError,'unit'):m.extract_series(rows,config,'2026-09-11','a'*64)
  with self.assertRaisesRegex(ValueError,'Header'):m.extract_series([['Date','Wrong']],self.config(),'2026-09-11','a'*64)
 def test_declared_frequency_must_match_source(self):
  config=self.config();config['startRow']=3
  rows=[['Date','Rate'],['频率','年度'],[dt.datetime(2024,12,31),1]]
  with self.assertRaisesRegex(ValueError,'Frequency'):m.extract_series(rows,config,'2026-09-11','a'*64)
 def test_annual_weight_not_expanded_into_months(self):
  config=self.config();config['frequency']='annual'
  rows=[['Date','Rate'],[dt.datetime(2023,12,31),13.743],[dt.datetime(2024,12,31),13.698]]
  series,audit=m.extract_series(rows,config,'2026-09-11','a'*64)
  self.assertEqual([p['period'] for p in series['points']],['2023','2024'])
 def test_numeric_alias_comparison_reports_changes_and_extension(self):
  result=m.compare_points([{'period':'2026-07','value':1},{'period':'2026-08','value':2}],[{'period':'2026-07','value':1.01},{'period':'2026-09','value':3}])
  self.assertEqual(result['conflictCount'],1);self.assertEqual(result['candidateOnlyCount'],1)
 def test_invalid_values_become_missing_not_zero(self):
  rows=[['Date','Rate'],[dt.datetime(2026,6,30),1],[dt.datetime(2026,7,31),'#N/A'],[dt.datetime(2026,8,31),2]]
  series,audit=m.extract_series(rows,self.config(),'2026-09-11','a'*64)
  self.assertIsNone(series['points'][1]['value']);self.assertEqual(audit['invalidCount'],1)
if __name__=='__main__':unittest.main()
