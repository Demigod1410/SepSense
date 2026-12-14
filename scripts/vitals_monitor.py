"""Vitals screen. Demonstration only, not a medical device.
Run: python3 vitals_monitor.py [port]      e.g. /dev/ttyACM0 or COM5
     python3 vitals_monitor.py --sim       (no board needed)
"""
import math, queue, random, sys, threading, time
import tkinter as tk

SIM = "--sim" in sys.argv
data = queue.Queue()

def parse(line):
    """DATA,object_C,ambient_C,hr,spo2,status -> dict, or None if not valid."""
    p = line.strip().split(",")
    if len(p) != 6 or p[0] != "DATA":
        return None
    try:
        temp, hr, spo2 = float(p[1]), int(p[3]), int(p[4])
    except ValueError:
        return None
    return {"temp": temp if math.isfinite(temp) else None,
            "hr": hr if hr > 0 else None,
            "spo2": spo2 if spo2 > 0 else None, "status": p[5]}

def find_port():
    from serial.tools import list_ports
    ports = [p.device for p in list_ports.comports() if p.vid is not None]  # USB only
    return ports[0] if ports else None

def reader():
    if SIM:
        while True:
            data.put(f"DATA,{random.uniform(33, 35):.2f},27.0,{random.randint(72, 80)},98,OK")
            time.sleep(2)
    import serial
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    while True:  # keeps retrying, so the board can be unplugged and replugged
        try:
            port = args[0] if args else find_port()
            if not port:
                raise IOError("no USB board found")
            with serial.Serial(port, 115200, timeout=2) as s:
                while True:
                    data.put(s.readline().decode(errors="ignore"))
        except Exception as e:
            data.put(f"ERR,{e}")
            time.sleep(3)

root = tk.Tk()
root.title("Vitals monitor")
root.configure(bg="#10242e")
root.columnconfigure((0, 1, 2), weight=1)

def tile(row, col, title, colour):
    f = tk.Frame(root, bg="white", padx=20, pady=12)
    f.grid(row=row, column=col, padx=8, pady=8, sticky="nsew")
    tk.Label(f, text=title, bg="white", font=("Arial", 14)).pack()
    value = tk.Label(f, text="--", bg="white", fg=colour, font=("Arial", 40, "bold"), width=8)
    value.pack()
    return value

hr_v = tile(0, 0, "Heart rate (bpm)", "#b3261e")
spo2_v = tile(0, 1, "SpO₂ (%)", "#0f766e")
temp_v = tile(0, 2, "Surface temperature (°C)", "#a65a00")
status = tk.StringVar(value="Waiting for the board")
tk.Label(root, textvariable=status, bg="#10242e", fg="white").grid(row=1, column=0, columnspan=3, pady=4)
seen = {}  # when each pulse reading was last valid

last = 0
def refresh():
    global last
    while not data.empty():
        line = data.get()
        d = parse(line)
        if d:
            last = time.time()
            for key, w in (("hr", hr_v), ("spo2", spo2_v)):
                if d[key]:
                    w.config(text=d[key])
                    seen[key] = last
                elif d["status"] == "NO_FINGER" or last - seen.get(key, 0) > 12:
                    w.config(text="--")
            temp_v.config(text="--" if d["temp"] is None else f"{d['temp']:.1f}")
            status.set(("SIMULATED DATA. " if SIM else "") + f"Sensor status: {d['status']}")
        elif line.startswith(("ERR,", "INFO,")):
            status.set(line.strip().split(",", 1)[1])
    if last and time.time() - last > 10:  # never leave old readings on screen
        for w in (hr_v, spo2_v, temp_v):
            w.config(text="--")
        status.set("No data from the board. Check the USB cable.")
        last = 0
    root.after(500, refresh)

threading.Thread(target=reader, daemon=True).start()
refresh()
root.mainloop()
