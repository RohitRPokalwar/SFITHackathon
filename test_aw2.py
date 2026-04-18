import asyncio
import os
import sys

# add parent directory to path
sys.path.append(os.path.join(os.path.dirname(__file__)))

from backend.api.main import get_ability_willingness, get_customer_detail

async def test():
    try:
        r = await get_ability_willingness("CUS-10042")
        print("Ability Willingness:", r)
    except Exception as e:
        print("AW Error", e)

    try:
        r2 = await get_customer_detail("CUS-10042")
        print("Detail Keys:", r2.keys())
        print("Account Info:", r2.get("account_info"))
        print("Financial Profile:", r2.get("financial_profile"))
    except Exception as e:
        print("Detail Error", e)

if __name__ == "__main__":
    asyncio.run(test())
