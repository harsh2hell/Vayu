"""
VAYU live intelligence layer.

Each module in this package reads one real public source and returns
normalised data plus provenance (source name, URL, fetch time). Nothing here
invents values: when a source does not report something, the field is None.

    gdacs.py        GDACS (UN/EC) tropical cyclone events and tracks
    jtwc.py         JTWC Indian Ocean advisory and warnings
    imd.py          IMD RSMC New Delhi official bulletins
    sachet.py       NDMA SACHET CAP alerts (IMD, SDMAs, INCOIS)
    environment.py  Open-Meteo marine and atmospheric analysis
    news.py         Google News headlines
    hub.py          background scheduler, cache and storm fusion
    ledger.py       tamper-evident hash-chain ledger of warnings
"""
