# MORPHIUS — Plugin VST3 para FL Studio (Windows 11)

Sintetizador analógico minimalista Lead/Bass con el personaje **Tiny Titan** en 3D interactivo, logo oficial **MORPHIUS**, luz del pecho apagada en reposo que sube gradualmente al tocar notas, y animación reactiva de boca, cabeza y cuerpo.

## Características
- **Personaje 3D en tiempo real**: `Tiny Titan` con shader personalizado:
  - En reposo (`IDLE`): la luz cian del pecho permanece **totalmente apagada**.
  - Al tocar notas en teclado MIDI o teclado en pantalla: el núcleo del pecho **sube gradualmente de intensidad** (acumulando energía mientras tocas y desvaneciéndose al soltar), mientras su boca/mandíbula y cabeza reaccionan al ritmo y altura de las notas.
- **Controles de hardware clásicos**:
  - `MONO / LEGATO` con botón LED retroiluminado cálido
  - `PORTAMENTO` (`0–10`) con deslizamiento exponencial suave
  - `MODE` (`N` analógico clásico / `S` dual-saw saturado)
  - `BEND RANGE` con pantalla LCD (`1–24` semitonos, por defecto `3`) y flechas `▲/▼`
  - Ruedas `PITCH` (con retorno al centro) y `MOD` (vibrato + apertura de filtro)
  - Controles de tono: `CUTOFF`, `RESO`, `SUB / DRIVE`, `RELEASE`, `OUTPUT` + 6 presets

---

## 1. Probar vista previa interactiva ahora mismo (Mac)
Puedes probar el robot 3D, la luz del pecho, la boca, los controles y el sonido analógico directamente en tu navegador desde la carpeta `ui/`:

```bash
cd ui
npm run dev
```

Abre la URL local que muestra Vite (por defecto `http://localhost:5173`) y toca con el ratón o con el teclado de tu Mac (`A W S E D F T G Y H U J K O L P`), o conecta un teclado MIDI USB.

---

## 2. Obtener `Morphius.vst3` para FL Studio en Windows 11

### Opción A — Compilación automática en la nube (GitHub Actions, recomendado desde Mac)
1. Sube esta carpeta a un repositorio en tu cuenta de GitHub (`main` o `master`).
2. Entra a la pestaña **Actions** → **Build Morphius VST3 for Windows 11** (se ejecuta solo al subir).
3. Al terminar (~5 min), descarga el archivo **`Morphius-Windows11-VST3.zip`** desde **Artifacts**.

### Opción B — Compilar directamente en tu PC Windows 11
Requisitos: **Visual Studio 2022** (C++ Desktop), **CMake**, **Git** y **Node.js 20+**.
1. Haz doble clic en `build_windows.bat`.
2. El plugin compilado quedará en `build\Morphius_artefacts\Release\VST3\Morphius.vst3`.

---

## 3. Instalar en FL Studio (Windows 11)
1. Descomprime `Morphius-Windows11-VST3.zip`.
2. Copia la **carpeta completa** `Morphius.vst3` a:
   ```
   C:\Program Files\Common Files\VST3\
   ```
3. Abre **FL Studio** → `Options` → `Manage plugins` → `Find installed plugins`.
4. Busca **Morphius** en tu lista de instrumentos y cárgalo en el Channel Rack.

> **Nota para Windows 11**: Windows 11 incluye **Microsoft Edge WebView2** preinstalado de fábrica, necesario para mostrar la escena 3D dentro de FL Studio.

