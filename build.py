from base64 import b64encode
from pathlib import Path
html = Path('index.html').read_text()
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n'+Path('style.css').read_text()+'\n</style>')
for script in ('fflate.js','app.js','studio.js','procedural.js','dither.js','generator.js','paint.js','workspace.js'):
    html = html.replace(f'<script src="{script}"></script>', '<script>\n'+Path(script).read_text()+'\n</script>')
html = html.replace('pixel.woff2', 'data:font/woff2;base64,'+b64encode(Path('pixel.woff2').read_bytes()).decode())
html = html.replace('</body>', '<template id="font-license">'+Path('LICENSE-Jersey').read_text()+'</template></body>')
license_text = Path('LICENSE-fflate').read_text()
Path('Quadra.html').write_text(html.replace('</body>', '<template id="fflate-license">'+license_text+'</template></body>'))
