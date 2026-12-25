"""Генерация иконки QSDEC Browser (PNG + ICO).

Тонкая обёртка над Node-генератором make-qsdec-icon.cjs (тот же стиль/фон:
тёмный скруглённый квадрат + градиентная буква Q).
Запуск:  python scripts/make-icon.py [размер_превью]
"""
import os
import subprocess
import sys


def main():
    js = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'make-qsdec-icon.cjs')
    raise SystemExit(subprocess.call(['node', js] + sys.argv[1:]))


if __name__ == '__main__':
    main()
