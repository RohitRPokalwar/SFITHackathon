import requests

try:
    r = requests.get('http://127.0.0.1:8000/api/customers/CUS-10042/ability-willingness')
    print("Code:", r.status_code)
    print("Response:", r.text)

    r2 = requests.get('http://127.0.0.1:8000/api/customers/CUS-10042')
    print("Details code:", r2.status_code)
    print("Details Response:", r2.text[:200])
except Exception as e:
    print(e)
