# Pastillero

Aplicación web instalable (PWA) para el seguimiento de medicamentos. Diseñada para personas mayores y cualquier persona que necesite recordar sus pastillas.

## Qué hace

- **Vista del día**: muestra las tomas pendientes con un botón grande para marcar cada una
- **Semáforo visual**: verde = tomada, amarillo = pendiente, rojo = pasó la hora
- **Registro con hora real**: guarda cuándo se tomó cada dosis, no solo que se marcó
- **Dashboard**: progreso del día, racha de días perfectos, adherencia semanal
- **Historial**: navegable por día y medicamento, exportable a CSV y PDF
- **Compartir resumen**: envía el estado del día por WhatsApp con un toque
- **Alarmas dentro de la app**: aviso en pantalla, sonido y notificación cuando es hora de tomar un medicamento (mientras la app está abierta)
- **Primer uso guiado**: pide nombre, edad y medicamentos antes de empezar a usar la app
- **Funciona offline**: todo se guarda en el dispositivo, no necesita internet después de instalar

## Stack

HTML + CSS + JavaScript vanilla. Sin frameworks, sin build step. Un solo `index.html` con `styles.css` y `app.js`.

- **Persistencia**: IndexedDB (datos en el dispositivo)
- **PWA**: `manifest.json` + `service-worker.js`
- **Hosting**: GitHub Pages

## Cómo usarlo

1. Abre la URL en el navegador del celular
2. Toca "Agregar a pantalla de inicio" (Android) o Compartir → "Agregar a inicio" (iPhone)
3. La primera vez te pedirá tu nombre, edad y medicamentos
4. En Ajustes → "Activar alarmas" para recibir también notificaciones del sistema

## Deploy en GitHub Pages

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/pastillero.git
git push -u origin main
```

En GitHub: Settings → Pages → Source: **main** branch, carpeta **/ (root)** → Save.

La app estará en `https://TU_USUARIO.github.io/pastillero/`

### Iconos PNG

Antes de hacer deploy, abre `generate-icons.html` en un navegador, descarga los dos PNGs y guárdalos en `icons/`. Esto es necesario para que la app se vea bien al instalarla.

## Estructura

```
index.html           Aplicación principal
styles.css           Estilos
app.js               Lógica
manifest.json        Configuración PWA
service-worker.js    Cache offline
icons/
  icon.svg           Icono vectorial
  icon-192.png       Icono 192x192 (generar con generate-icons.html)
  icon-512.png       Icono 512x512 (generar con generate-icons.html)
```

## Privacidad

Todos los datos se guardan solo en el dispositivo. Nada se envía a ningún servidor. El botón de compartir siempre muestra el mensaje antes de enviarlo.

## Licencia

MIT
