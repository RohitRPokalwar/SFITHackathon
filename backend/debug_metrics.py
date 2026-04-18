import os
import sys
import pandas as pd
import numpy as np
import json
import traceback

# Setup paths
ROOT = r"c:\Users\RRP\SFIT-MUMBAI2\backend"
sys.path.insert(0, ROOT)
os.chdir(ROOT)

from api.main import get_overview_metrics, load_data

async def debug():
    try:
        print("Attempting to call get_overview_metrics...")
        metrics = await get_overview_metrics()
        print("Success!")
        print(metrics)
    except Exception:
        print("Caught Exception:")
        traceback.print_exc()

if __name__ == "__main__":
    import asyncio
    asyncio.run(debug())
