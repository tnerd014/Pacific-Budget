import sys
from PIL import Image

def process_image(filepath):
    try:
        img = Image.open(filepath).convert("RGBA")
        width, height = img.size
        pixels = img.load()
        
        # We want to make the white corners transparent.
        # We'll use a simple BFS floodfill from the 4 corners.
        
        visited = set()
        stack = [(0, 0), (width-1, 0), (0, height-1), (width-1, height-1)]
        
        for sx, sy in stack:
            if (sx, sy) not in visited:
                q = [(sx, sy)]
                visited.add((sx, sy))
                
                while q:
                    x, y = q.pop(0)
                    r, g, b, a = pixels[x, y]
                    
                    # If it's very close to white
                    if r > 235 and g > 235 and b > 235:
                        # Make it transparent but keep its RGB (or just make it transparent black)
                        pixels[x, y] = (255, 255, 255, 0)
                        
                        for dx, dy in [(-1,0), (1,0), (0,-1), (0,1)]:
                            nx, ny = x + dx, y + dy
                            if 0 <= nx < width and 0 <= ny < height and (nx, ny) not in visited:
                                visited.add((nx, ny))
                                q.append((nx, ny))
                    elif r > 100 and g > 150 and b > 150:
                        # Not white, probably the edge of the turquoise. We won't spread further.
                        pass
        
        # Simple anti-aliasing cleanup for the halo:
        # Check pixels that are not fully transparent and have transparent neighbors.
        # If they are very light, make them more transparent.
        for x in range(width):
            for y in range(height):
                r, g, b, a = pixels[x, y]
                if a == 255 and r > 200 and g > 200 and b > 200:
                    # check if next to transparent
                    is_edge = False
                    for dx, dy in [(-1,0), (1,0), (0,-1), (0,1)]:
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < width and 0 <= ny < height:
                            if pixels[nx, ny][3] == 0:
                                is_edge = True
                                break
                    if is_edge:
                        # Soften the alpha
                        pixels[x, y] = (r, g, b, 128)
                        
        img.save(filepath)
        print(f"Processed {filepath}")
    except Exception as e:
        print(f"Error processing {filepath}: {e}")

process_image("public/icon-192.png")
process_image("public/icon-512.png")
process_image("public/apple-touch-icon.png")
