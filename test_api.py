import urllib.request, json
try:
    req = urllib.request.Request("http://127.0.1:8000/api/customers/at-risk")
    with urllib.request.urlopen(req, timeout=10) as response:
        data = json.loads(response.read().decode())
        if isinstance(data, list):
            print(f"Returned {len(data)} customers")
            for c in data[:5]:
                print(c.get("customer_id"))
        else:
            print("Returned:", type(data))
except Exception as e:
    print("Error:", e)
