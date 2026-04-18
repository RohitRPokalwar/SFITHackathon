import os
import sys
import time
import json
import random

sys.stdout.reconfigure(encoding='utf-8')

# Add backend to path
ROOT = os.path.dirname(os.path.abspath(__file__))

def run_simulation(interval=2.0):
    print("="*60)
    print(" 🚀 REAL-TIME RISK SCORING SIMULATION")
    print(f" Reading from: data/scored_customers.json")
    print(f" Outputting to: data/latest_stream_results.json")
    print(f" Interval: {interval} seconds")
    print("="*60)

    # Load simulation data
    input_path = os.path.join(ROOT, "data", "scored_customers.json")
    if not os.path.exists(input_path):
        print(f"❌ Error: {input_path} not found.")
        return

    with open(input_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    if not data:
        print("Data is empty.")
        return

    total_rows = len(data)
    
    # Path for sharing results with the API/Frontend
    output_path = os.path.join(ROOT, "data", "latest_stream_results.json")

    try:
        idx = 0
        while idx < total_rows:
            row = data[idx]
            latency = random.uniform(5.0, 45.0)
            
            # Combine with identity info for display
            display_result = {
                "customer_id": row.get("customer_id", ""),
                "name": row.get("name", ""),
                "city": row.get("city", ""),
                "timestamp": time.strftime("%H:%M:%S"),
                "risk_score": row.get("ensemble_prob", 0),
                "risk_level": row.get("risk_level", "LOW"),
                "anomaly": row.get("anomaly_flag", False),
                "explanation": row.get("human_explanation", ""),
                "latency_ms": round(latency, 2)
            }
            
            # Print to console
            color = "\033[91m" if display_result["risk_level"] == "HIGH" else "\033[93m" if display_result["risk_level"] == "MEDIUM" else "\033[92m"
            reset = "\033[0m"
            
            print(f"[{display_result['timestamp']}] {display_result['customer_id']} | {display_result['name']} | "
                  f"Score: {color}{display_result['risk_score']:.4f}{reset} | "
                  f"Level: {color}{display_result['risk_level']}{reset} | "
                  f"Latency: {display_result['latency_ms']}ms")
            
            if display_result["anomaly"]:
                print(f"   ⚠️  ANOMALY DETECTED for {display_result['customer_id']}")

            # Save to JSON for "Live Flagging" UI
            # We'll maintain a list of the last 10 flags
            try:
                if os.path.exists(output_path):
                    with open(output_path, "r", encoding="utf-8") as f:
                        recent_flags = json.load(f)
                else:
                    recent_flags = []
            except Exception:
                recent_flags = []
                
            recent_flags.insert(0, display_result)
            recent_flags = recent_flags[:10] # Keep last 10
            
            with open(output_path, "w", encoding="utf-8") as f:
                json.dump(recent_flags, f, indent=2)
            
            idx += 1
            if idx >= total_rows:
                print("\nReached end of data. Restarting simulation...")
                idx = 0
                
            time.sleep(interval)

    except KeyboardInterrupt:
        print("\n🛑 Simulation stopped by user.")

if __name__ == "__main__":
    run_simulation(interval=2.0)
