"""Writes the app icon (opaque 1024) and the square launch image into the Xcode asset catalog."""
import sys
from PIL import Image

src, cat = sys.argv[1], sys.argv[2]
Image.open(f"{src}/icon.png").convert("RGB").save(f"{cat}/AppIcon.appiconset/AppIcon-512@2x.png")
strip = Image.open(f"{src}/launch-strip.png").convert("RGB")
sq = Image.new("RGB", (2732, 2732), (13, 15, 43))
sq.paste(strip, ((2732 - strip.width) // 2, 0))
for name in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
    sq.save(f"{cat}/Splash.imageset/{name}")
print("icon and launch image written")
