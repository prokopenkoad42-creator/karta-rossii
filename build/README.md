# Пересборка геоданных карты

Готовые данные (`../data/regions.topojson` и `../data/regions.topojson.js`) уже
лежат в проекте. Этот каталог нужен только если требуется их **пересобрать**.

## Что здесь

- `build_data.py` — объединяет 85 субъектов РФ + 4 региона 2022 г., проставляет
  столицы, координаты центров и федеральные округа, чинит антимеридиан.
- `ukraine_adm1.geojson` — области Украины (geoBoundaries, gbOpen UKR ADM1);
  из них берутся Донецкая, Луганская, Запорожская и Херсонская.

## Шаги

Требуются `python3` и `node`/`npx` (для `mapshaper`).

```bash
cd build

# 1. Скачать базовый слой РФ (85 субъектов, Крым+Севастополь,
#    антимеридиан исправлен, рус. названия). ~17 МБ.
curl -sL \
  "https://raw.githubusercontent.com/victorcheney/russian_regions_map/main/russian_regions_fix.geojson" \
  -o ru85_raw.geojson

# (ukraine_adm1.geojson уже лежит рядом; при необходимости перекачать:
#  см. https://www.geoboundaries.org/api/current/gbOpen/UKR/ADM1/ -> simplifiedGeometryGeoJSON)

# 2. Собрать единый GeoJSON 89 субъектов с метаданными.
python3 build_data.py            # -> ru89.geojson

# 3. Упростить и сконвертировать в TopoJSON.
npx -y mapshaper ru89.geojson \
  -simplify 5% keep-shapes weighted \
  -o format=topojson id-field=id ../data/regions.topojson

# 4. Обновить встроенную копию для работы без сервера (file://).
python3 -c "d=open('../data/regions.topojson').read(); open('../data/regions.topojson.js','w').write('window.RU_TOPO='+d+';')"
```

## Параметры, которые можно менять

- **Детализация контуров** — число в `-simplify` (5% — компромисс размер/качество;
  3% мельче, 10% детальнее и тяжелее). `keep-shapes` не даёт исчезнуть мелким
  субъектам (Москва, Севастополь и т. п.).
- **Состав субъектов** — словари `RU` и `NEW_2022` в `build_data.py`.
- **Столицы / координаты / округа** — словари `RU` и `CAP` в `build_data.py`.

> ⚠️ Не используйте `mapshaper -clean`: он удаляет «слайверы» и вместе с ними
> крошечный анклав Москвы. Текущая команда это учитывает.
