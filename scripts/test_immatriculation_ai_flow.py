import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from supabase import create_client

SUPABASE_URL = os.getenv('SUPABASE_URL')
SUPABASE_SERVICE_ROLE_KEY = os.getenv('SUPABASE_SERVICE_ROLE_KEY')

if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
    raise SystemExit('Please set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running this script')

client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

# Example: pick the latest demand and trigger the analysis edge function
resp = client.table('demandes_immatriculation').select('id').order('created_at', desc=True).limit(1).execute()
if not resp.data:
    raise SystemExit('No immatriculation request found')

demande_id = resp.data[0]['id']
print(f'Running AI analysis for {demande_id}')
result = client.functions.invoke('analyze-immatriculation', {
    'method': 'POST',
    'body': {'demande_id': demande_id},
})
print(result)

row = client.table('demandes_immatriculation').select('risk_score, ai_recommendation, extracted_data, statut').eq('id', demande_id).single().execute()
print(row.data)
