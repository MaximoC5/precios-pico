# Precios Pico

Aplicación móvil **Android** minimalista para comparar precios de supermercados y mayoristas en **General Pico, La Pampa (CP 6360)**, con funcionamiento **100% offline** y actualización diaria automática.

## Supermercados incluidos (General Pico · CP 6360)
- **La Anónima** — Calle 7 N° 1064 (Centro) y Calle 9 N° 51 (Stella Maris) + ofertas **La Anónima PLUS**
- **Cooperativa Obrera** — Calle 1 Oeste N° 698
- **ChangoMâs** — Calle 319 N° 352 (+ enriquecimiento *on-demand* con **Más Online** VTEX para CP 6360)
- **Diarco Mayorista** — Ruta Prov. N° 1 y Camino Aeropuerto (precios unitarios y por bulto)
- **Super Muy Barato Mayorista** — Av. Circunvalación Juan Domingo Perón 1286 (Sucursal ID `8`, con precios, descuentos por cantidad y fotos)
- **Farmacity** — Av. San Martín N° 659

## Funcionalidades principales
- **Búsqueda en vivo offline** sobre ~35.000 productos con filtro **La Anónima PLUS**, **Solo por unidad** y chips de categorías.
- **Comparación desplegable** por sucursal con precios por kg/litro cuando SEPA los informa y apertura directa en **Google Maps** al tocar cualquier logo.
- **Escáner de códigos de barras nativo (Google ML Kit)** 100% offline con linterna, ingreso manual y acceso a *"Ver productos similares"*.
- **Carrito con carpetas** armado mediante **dictado por voz (`es-AR`)** y parser liviano offline, cálculo de **Total estimado**, ahorro y comparativa *"1 súper vs. repartir"*.
- **Enriquecimiento *on-demand* (Capa 2):** al buscar o escanear con conexión, consulta fotos oficiales y promociones puntuales de Más Online y La Anónima en segundo plano y las guarda en caché local.
- **Preferencias editables:** filtros por defecto al iniciar, modo **Letra grande**, sincronización **Solo con Wi-Fi**, actualización manual y limpieza de caché.

## Estructura del repositorio
- `etl/build_catalog.py`: ETL diario en Python (SEPA Minorista + Mayoristas + Super Muy Barato + La Anónima Plus + warmup Más Online).
- `docs/data/`: snapshot diario comprimido (`manifest.json` + `catalog.json.gz`, ~0,8 MB) publicado vía GitHub Pages.
- `app/`: aplicación React + TypeScript + Vite empaquetada en Android con Capacitor.
- `assets/app-icon.svg` y `assets/logos/`: ícono de la app y logos oficiales verificados.
- `.github/workflows/daily-prices.yml`: cron diario (09:30 ART) que regenera y publica los precios.
- `.github/workflows/build-apk.yml`: compilación opcional de APK en la nube.

## Instalación en Android
1. Copiar `PreciosPico-v1.0.0.apk` al teléfono Android (por USB, Drive o WhatsApp).
2. Abrir el archivo y habilitar *"Instalar aplicaciones desconocidas"* si Android lo solicita.
3. Abrir **Precios Pico**: el catálogo inicial viene embebido dentro del APK (funciona sin señal desde el primer momento) y se actualiza solo cuando hay conexión.
