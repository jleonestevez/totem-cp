#!/usr/bin/env python3
import subprocess
import os
import sys
import glob

askpass_script = os.path.expanduser('~/.ssh_askpass_tmp.sh')
with open(askpass_script, 'w') as f:
    f.write('#!/bin/sh\necho "C3ntr4L.20.26"\n')
os.chmod(askpass_script, 0o755)

env = os.environ.copy()
env['SSH_ASKPASS'] = askpass_script
env['SSH_ASKPASS_REQUIRE'] = 'force'
env['DISPLAY'] = ':0'

REMOTE_HOST = sys.argv[1] if len(sys.argv) > 1 else 'mhzgc-190-196-223-70.run.pinggy-free.link'
REMOTE_PORT = sys.argv[2] if len(sys.argv) > 2 else '35767'
REMOTE_USER = 'admin'

def run_ssh(cmd_str):
    ssh_cmd = [
        'ssh',
        '-p', REMOTE_PORT,
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'UserKnownHostsFile=/dev/null',
        '-o', 'LogLevel=ERROR',
        '-o', 'ConnectTimeout=30',
        f"{REMOTE_USER}@{REMOTE_HOST}",
        cmd_str
    ]
    print(f"Executing remote: {cmd_str}")
    res = subprocess.run(ssh_cmd, env=env, capture_output=True, text=True)
    if res.stdout:
        print("STDOUT:\n", res.stdout)
    if res.stderr:
        print("STDERR:\n", res.stderr)
    return res.returncode

def transfer_files(local_path, remote_path):
    scp_cmd = [
        'scp',
        '-P', REMOTE_PORT,
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'UserKnownHostsFile=/dev/null',
        '-o', 'LogLevel=ERROR',
        '-o', 'ConnectTimeout=30',
        local_path,
        f"{REMOTE_USER}@{REMOTE_HOST}:{remote_path}"
    ]
    print(f"Transferring {local_path} -> {remote_path}...")
    res = subprocess.run(scp_cmd, env=env, capture_output=True, text=True)
    if res.stdout:
        print("STDOUT:\n", res.stdout)
    if res.stderr:
        print("STDERR:\n", res.stderr)
    if res.returncode != 0:
        raise RuntimeError(f"SCP failed with code {res.returncode}")
    print("Transfer OK!")

if __name__ == '__main__':
    pack_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'pack'))
    appimages = glob.glob(f"{pack_dir}/*.AppImage")
    debs = glob.glob(f"{pack_dir}/*.deb")
    
    if not appimages and not debs:
        print("No AppImage or DEB found in dist/pack!")
        sys.exit(1)
        
    for ai in appimages:
        filename = os.path.basename(ai)
        print(f"Found AppImage: {ai}")
        # Transfer to /tmp first to avoid file locking
        transfer_files(ai, f"/tmp/{filename}")
        
        # Stop running application
        print("Stopping existing processes...")
        run_ssh("pkill -9 -f 'CentralParking|BraveTuring|AppImage|electron' 2>/dev/null || true; sleep 1")
        
        # Move into place
        run_ssh(f"mkdir -p ~/Desktop ~/Escritorio && mv -f /tmp/{filename} ~/Desktop/{filename} && chmod +x ~/Desktop/{filename} && cp -f ~/Desktop/{filename} ~/Escritorio/ 2>/dev/null || true")

    for deb in debs:
        print(f"Found DEB: {deb}")
        filename = os.path.basename(deb)
        transfer_files(deb, f"/tmp/{filename}")
        run_ssh(f"mv -f /tmp/{filename} ~/Desktop/{filename} && cp -f ~/Desktop/{filename} ~/Escritorio/ 2>/dev/null || true")

    # Update Desktop shortcut with kiosk mode
    desktop_entry = """[Desktop Entry]
Name=Central Parking Totem
Comment=Totem de Autoservicio Central Parking
Exec=/home/admin/Desktop/CentralParkingTotem-1.0.0-arm64.AppImage --kiosk --no-sandbox
Icon=/home/admin/.central-parking-totem/icon.png
Terminal=false
Type=Application
Categories=Utility;
"""
    run_ssh(f"cat << 'EOF' > ~/Desktop/CentralParkingTotem.desktop\n{desktop_entry}\nEOF\nchmod +x ~/Desktop/CentralParkingTotem.desktop && cp -f ~/Desktop/CentralParkingTotem.desktop ~/Escritorio/ 2>/dev/null || true")
    
    print("Listing remote desktop contents:")
    run_ssh("ls -lh ~/Desktop ~/Escritorio")

    print("Launching new application...")
    run_ssh("adb forward tcp:11335 tcp:11335 && DISPLAY=:0 XAUTHORITY=/home/admin/.Xauthority nohup /home/admin/Desktop/CentralParkingTotem-1.0.0-arm64.AppImage --kiosk --no-sandbox >/tmp/totem.log 2>&1 &")
    
    import time
    time.sleep(3)
    print("Checking running processes:")
    run_ssh("ps aux | grep -iE 'CentralParking|AppImage' | grep -v grep")

