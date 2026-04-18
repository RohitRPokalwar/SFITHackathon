import sqlite3
import pandas as pd

conn = sqlite3.connect('backend/praeventix_cache.db')
df = pd.read_sql("SELECT customer_id, risk_score, ensemble_prob FROM scored_cache", conn)
print(f"Total rows in scored_cache: {len(df)}")
print(f"Greater than 0.40 risk_score: {len(df[df['risk_score'] >= 0.40])}")
print("Sample:")
print(df.head())
