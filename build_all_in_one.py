#!/usr/bin/env python3
"""Compatibility entry point. Keep one bundler for the dashboard and all tools."""
from pathlib import Path
import subprocess

if __name__ == '__main__':
    try:
        subprocess.run(['node', str(Path(__file__).with_suffix('.js'))], check=True)
    except FileNotFoundError:
        raise SystemExit('Install Node.js to regenerate the portable HTML file.')
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.returncode)
