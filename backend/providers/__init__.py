"""Official data adapters produce validated batches; see clients.py, series-mappings.json and ingestion.py.

Secrets belong only in environment variables, never source metadata.
"""
from dataclasses import dataclass
from typing import Protocol
import os

@dataclass(frozen=True)
class ProviderConfig:
    name: str
    base_url: str
    key_env: str

    def api_key(self):
        return os.getenv(self.key_env)

PROVIDERS = {
    'fred': ProviderConfig('fred', 'https://api.stlouisfed.org/fred/', 'FRED_API_KEY'),
    'bls': ProviderConfig('bls', 'https://api.bls.gov/publicAPI/v2/', 'BLS_API_KEY'),
    'bea': ProviderConfig('bea', 'https://apps.bea.gov/api/data/', 'BEA_API_KEY'),
    'nyfed': ProviderConfig('nyfed', 'https://markets.newyorkfed.org/api/', 'NYFED_API_KEY'),
    'treasury': ProviderConfig('treasury', 'https://home.treasury.gov/', ''),
}

class Provider(Protocol):
    def fetch_batch(self, *, series_ids: list[str], release_id: str) -> dict:
        """Return releaseId/sourceEdition/updates/newSeries/chartDefinitions.

        Retain frequency, units, missing status, publication/retrieval dates,
        source URLs without credentials, and explicit revision reasons.
        Apply through update-macro-data.mjs, never write observations directly.
        """
        ...

from .clients import PUBLICATION_URLS
PROVIDERS.update({name: ProviderConfig(name, url, '') for name, url in PUBLICATION_URLS.items()})
