import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

maplibregl.setWorkerUrl(workerUrl)
import type { LngLat } from '../lib/geo'
import type { Plan } from '../lib/optimize'

const STYLE = 'https://tiles.openfreemap.org/styles/positron'

export function RouteMap({ line, nopeage, plan }: { line: LngLat[]; nopeage?: LngLat[]; plan?: Plan }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const markers = useRef<maplibregl.Marker[]>([])

  useEffect(() => {
    if (!el.current) return
    const m = new maplibregl.Map({ container: el.current, style: STYLE, center: [2.5, 46.6], zoom: 5, attributionControl: { compact: true } })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.current = m
    return () => m.remove()
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m || !line.length) return
    const draw = () => {
      const set = (id: string, coords: LngLat[] | undefined, color: string, width: number, dash?: number[]) => {
        const data: any = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords ?? [] } }
        const src = m.getSource(id) as maplibregl.GeoJSONSource | undefined
        if (src) src.setData(data)
        else {
          m.addSource(id, { type: 'geojson', data })
          m.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, ...(dash ? { 'line-dasharray': dash } : {}) } })
        }
      }
      set('nopeage', nopeage, '#0B7A53', 4, [1.5, 1.5])
      set('route', line, '#1B4FD8', 5)
      const b = new maplibregl.LngLatBounds()
      line.forEach((p) => b.extend(p))
      m.fitBounds(b, { padding: 40, duration: 0 })
    }
    if (m.isStyleLoaded()) draw()
    else m.once('load', draw)
  }, [line, nopeage])

  useEffect(() => {
    const m = map.current
    if (!m) return
    markers.current.forEach((x) => x.remove())
    markers.current = []
    const add = (p: LngLat, cls: string, title: string) => {
      const d = document.createElement('div')
      d.className = 'mk ' + cls
      d.title = title
      markers.current.push(new maplibregl.Marker({ element: d }).setLngLat(p).addTo(m))
    }
    if (line.length) { add(line[0], 'mk-start', 'Départ'); add(line[line.length - 1], 'mk-end', 'Arrivée') }
    plan?.tickets.forEach((t, i) => {
      add([t.de.gare.lon, t.de.gare.lat], i === 0 ? 'mk-gare' : 'mk-cut', t.de.gare.nom)
      if (i === plan.tickets.length - 1) add([t.a.gare.lon, t.a.gare.lat], 'mk-gare', t.a.gare.nom)
    })
  }, [plan, line])

  return <div ref={el} className="map" role="img" aria-label="Carte de l'itinéraire" />
}
