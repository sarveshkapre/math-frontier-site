#!/usr/bin/env python3
"""Compatibility entry point for the shared browser/Node catalog importer."""
import os
import sys
from pathlib import Path
os.execvp("node", ["node", str(Path(__file__).with_suffix(".mjs")), *sys.argv[1:]])
