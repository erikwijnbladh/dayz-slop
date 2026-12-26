import * as T from 'three'
import { EXTENT, STEP, ROAD_HALF, roads } from '../sim/terrain.ts'
import type { World } from '../sim/world.ts'
import { noise, random } from '../sim/math.ts'
import { paintSurface } from './geometry.ts'
import type { Materials } from './geometry.ts'

// Bake line markings, shoulder wear and contact shadows once in map space. The
// geometry and markings always share the simulation's terrain and road network.
function surfaceMask(world: World) {
  const dim = 4096,
    scale = dim / (EXTENT * 2)
  const tex = paintSurface(dim, dim, (ctx) => {
    ctx.scale(scale, scale)
    ctx.translate(EXTENT, EXTENT)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(-EXTENT, -EXTENT, 2 * EXTENT, 2 * EXTENT)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    const stroke = (width: number, color: string) => {
      ctx.lineWidth = width
      ctx.strokeStyle = color
      ctx.beginPath()
      for (const path of roads) {
        ctx.moveTo(path[0].x, path[0].z)
        for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].z)
      }
      ctx.stroke()
    }
    for (let i = 6; i >= 0; i--) stroke(ROAD_HALF * 2 + i * 0.55, 'rgb(' + (255 - i * 34) + ',0,255)')
    ctx.setLineDash([3.8, 5.6])
    ctx.lineCap = 'butt'
    stroke(1.38, '#ff99ff')
    stroke(0.67, '#ffffff')
    ctx.setLineDash([])
    const stamp = document.createElement('canvas')
    stamp.width = stamp.height = 64
    const s = stamp.getContext('2d')!
    const gradient = s.createRadialGradient(32, 32, 1, 32, 32, 32)
    gradient.addColorStop(0, '#000000b5')
    gradient.addColorStop(0.38, '#00000068')
    gradient.addColorStop(1, '#00000000')
    s.fillStyle = gradient
    s.fillRect(0, 0, 64, 64)
    const shade = (x: number, z: number, r: number, d = r) =>
      ctx.drawImage(stamp, x - r, z - d, r * 2, d * 2)
    for (const t of world.trees) shade(t.x, t.z, t.height * 0.24)
    for (const h of world.houses) shade(h.x, h.z, h.width, h.depth)
    for (const r of world.rocks) shade(r.x, r.z, r.size * 1.35)
    // Only the blue component is used for occlusion on the road.
    for (const c of world.crates) {
      if (c.model === 'wreck') {
        shade(c.x, c.z, 2.1, 4.2)
        shade(c.x, c.z, 1.66, 3.7)
      } else shade(c.x, c.z, 0.83)
    }
  })
  tex.colorSpace = T.NoColorSpace
  tex.flipY = false
  return tex
}

function landMaterial(m: Materials, mask: T.Texture, lean = false) {
  const mat = new T.MeshLambertMaterial({ vertexColors: true })
  mat.customProgramCacheKey = () => (lean ? 'ground-fast' : 'ground')
  mat.onBeforeCompile = (shader) => {
    const samplers = {
      mask,
      meadow: m.tex.ground,
      needles: m.tex.woods,
      beach: m.tex.sand,
      asphalt: m.tex.asphalt,
      mud: m.tex.road,
    }
    for (const [key, value] of Object.entries(samplers)) shader.uniforms[key] = { value }
    shader.vertexShader =
      'varying vec3 worldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nworldPos = position;',
      )
    shader.fragmentShader =
      'varying vec3 worldPos;\n' +
      Object.keys(samplers)
        .map((k) => 'uniform sampler2D ' + k + ';')
        .join('\n') +
      '\n' +
      shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      lean
        ? `
      vec2 uv0=worldPos.xz;
      vec3 packedMask=texture2D(mask,uv0/1536.+.5).rgb;
      float shade=packedMask.b;
      float road=packedMask.r/max(.1,shade);
      float stripe=packedMask.g/max(.12,shade);
      vec3 soil=texture2D(meadow,uv0/6.4).rgb*vec3(1.,1.05,1.08);
      if(worldPos.y<2.6)soil=mix(soil,texture2D(beach,uv0/3.5).rgb*.88,1.-smoothstep(.2,2.4,worldPos.y));
      if(road>0.){
        float wear=(soil.g-.08)*.67;
        vec3 tar=texture2D(asphalt,uv0/4.15+vec2(.34,.02)).rgb*vec3(.39,.46,.51);
        tar+=clamp(wear,.0,.13)*.29;
        soil=mix(soil,tar,smoothstep(.32,.94,road+wear*.32));
        soil=mix(soil,vec3(.65,.45,.18),smoothstep(.88,.965,stripe)*clamp(.65+wear*1.72,0.,.96));
      }
      diffuseColor.rgb *= soil*(.26+.74*shade);
    `
        : `
      vec2 uv0=worldPos.xz;
      vec3 packedMask=texture2D(mask,uv0/1536.+.5).rgb;
      float shade=packedMask.b;
      float road=packedMask.r/max(.1,shade);
      float stripe=packedMask.g/max(.12,shade);
      vec3 meadowCol=texture2D(meadow,uv0/6.4).rgb;
      vec3 pathCol=texture2D(needles,uv0/4.2).rgb;
      vec3 textureNoise=texture2D(mud,uv0/3.3).rgb;
      float variation=texture2D(meadow,uv0/37.).r;
      vec3 soil=mix(meadowCol*vec3(1.02,1.07,1.18),pathCol*1.32,clamp((.59-shade)*1.6+variation,0.,1.));
      soil=mix(soil,texture2D(beach,uv0/3.5).rgb*.88,1.-smoothstep(.2,2.4,worldPos.y+variation*2.));
      if(road>0.){
        float wear=(textureNoise.g-.05)*2.;
        vec3 tar=texture2D(asphalt,uv0/4.15+vec2(.34,.02)).rgb*vec3(.45,.52,.57);
        vec2 rough=texture2D(mud,uv0/10.+variation*.06).gb;
        float patchMask=smoothstep(.04,.087,rough.x*.72+textureNoise.r*.28);
        float grazing=1.-abs(normalize(cameraPosition-worldPos).y);
        float reflection=pow(grazing,2.)*patchMask;
        tar+=vec3(.24,.26,.25)*reflection*(.4+variation+rough.y*2.);
        tar*=.79+.41*variation+textureNoise.r;
        vec3 shoulder=mix(soil,textureNoise*.67,smoothstep(.04,.77,road+wear));
        soil=mix(shoulder,tar,smoothstep(.77,1.0,road+wear*.32));
        soil=mix(soil,vec3(.65,.45,.18),smoothstep(.88,.965,stripe)*clamp(.65+wear*1.72,0.,.96));
      }
      diffuseColor.rgb *= soil*(.26+.74*shade)*(.85+variation);
    `,
    )
  }
  mat.addEventListener('dispose', () => mask.dispose())
  return mat
}

interface Tile {
  x: number
  z: number
  mesh: T.Mesh
  high: T.BufferGeometry
  low: T.BufferGeometry
}
function patch(w: World, x: number, z: number, count: number, step: number) {
  const xyz: number[] = [],
    colors: number[] = [],
    index: number[] = []
  for (let j = 0; j <= count; j++)
    for (let i = 0; i <= count; i++) {
      const u = x + i * step,
        v = z + j * step,
        y = w.terrain.at(u, v)
      const n = noise(u * 0.037, v * 0.037) * 0.28 + noise(u * 0.17, v * 0.17) * 0.09
      xyz.push(u, y, v)
      colors.push(0.79 + n, 0.75 + n, 0.74 + n)
      if (i < count && j < count) {
        const k = j * (count + 1) + i
        index.push(k, k + count + 1, k + 1, k + 1, k + count + 1, k + count + 2)
      }
    }
  // Skirts hide sub-metre seams where neighbouring LOD tiles change resolution.
  for (const [a, inc] of [
    [0, 1],
    [count, 1 + count],
    [count * (count + 1), 1],
    [0, 1 + count],
  ]) {
    const base = xyz.length / 3
    for (let i = 0; i <= count; i++) {
      const n = a + inc * i
      xyz.push(xyz[n * 3], xyz[n * 3 + 1] - 2.5, xyz[n * 3 + 2])
      colors.push(0.6, 0.58, 0.55)
      if (i < count) index.push(n, base + i, n + inc, base + i, base + i + 1, n + inc)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}
// A looping field of wave slopes. Two moving samples break up the repeating
// pattern, while mip filtering keeps distant ripples from shimmering.
function swellTexture() {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  const rng = random(842)
  const slopes = new Float32Array(size * size * 2)
  for (let n = 0; n < 42; n++) {
    const angle = (rng() - 0.5) * Math.PI * 1.6
    const bands = 1.5 + Math.pow(rng(), 2) * 39
    const u = Math.round(Math.cos(angle) * bands),
      v = Math.round(Math.sin(angle) * bands)
    const phase = rng() * Math.PI * 2
    const k = 0.12 / (1 + bands * 0.024)
    for (let i = 0; i < size * size; i++) {
      const s = Math.cos(((u * (i % size) + v * Math.floor(i / size)) * 2 * Math.PI) / size + phase) * k
      slopes[i * 2] += (s * u) / bands
      slopes[i * 2 + 1] += (s * v) / bands
    }
  }
  for (let i = 0; i < size * size; i++) {
    pixels[4 * i] = Math.round(127.5 + 127 * Math.tanh(slopes[2 * i]))
    pixels[4 * i + 1] = Math.round(127.5 + 127 * Math.tanh(slopes[2 * i + 1]))
    pixels[4 * i + 3] = 255
  }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
export class Coast {
  tiles: Tile[] = []
  ground: T.Material
  simple: T.Material
  sky: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  sea: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  mountains: T.Mesh[] = []
  constructor(scene: T.Scene, m: Materials, world: World) {
    const mask = surfaceMask(world)
    const mat = (this.ground = landMaterial(m, mask))
    this.simple = landMaterial(m, mask, true)
    const size = 96
    for (let z = -EXTENT; z < EXTENT; z += size)
      for (let x = -EXTENT; x < EXTENT; x += size) {
        const high = patch(world, x, z, size / STEP, STEP),
          low = patch(world, x, z, size / 8, 8)
        const mesh = new T.Mesh(high, mat)
        mesh.receiveShadow = true
        mesh.renderOrder = 2
        scene.add(mesh)
        this.tiles.push({ mesh, high, low, x: x + size / 2, z: z + size / 2 })
      }
    const sky = new T.ShaderMaterial({
      depthWrite: false,
      side: T.BackSide,
      uniforms: {
        panorama: { value: m.tex.sky },
        horizon: { value: new T.Color() },
        sunlight: { value: 1 },
        wet: { value: 0 },
        elapsed: { value: 0 },
      },
      vertexShader: `varying vec2 coord;
       void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
       uniform sampler2D panorama;uniform vec3 horizon;uniform float sunlight;uniform float wet;uniform float elapsed;
       varying vec2 coord;
       void main(){
        vec2 uv=coord;uv.x+=elapsed*.000115;
        vec3 base=texture2D(panorama,uv).rgb;
        base*=mix(vec3(.055,.105,.18),vec3(1.6,1.71,1.78),sunlight)*(1.-wet*.18);
        float sky=smoothstep(.49,.722,uv.y);
        vec3 col=mix(horizon,base,sky);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
       }`,
    })
    this.sky = new T.Mesh(new T.SphereGeometry(855, 64, 32), sky)
    this.sky.renderOrder = 4
    scene.add(this.sky)
    const water = new T.ShaderMaterial({
      uniforms: {
        swell: { value: swellTexture() },
        time: { value: 0 },
        fogColor: { value: new T.Color() },
        density: { value: 0 },
        light: { value: 1 },
      },
      vertexShader: `
        varying vec3 pos;
        void main(){vec4 w=modelMatrix*vec4(position,1.);pos=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}
      `,
      fragmentShader: `
        varying vec3 pos;
        uniform sampler2D swell;
        uniform float time;uniform vec3 fogColor;uniform float density;uniform float light;
        void main(){
          float t=time;
          float d=distance(pos,cameraPosition);
          vec3 ray=normalize(cameraPosition-pos);
          vec2 uv=pos.xz;
          vec2 wave=texture2D(swell,uv/18.+vec2(-.021,.014)*t).rg-.5;
          vec2 detail=texture2D(swell,uv.yx/5.3+vec2(.044,.018)*t+wave*.014).gr-.5;
          vec2 gradient=wave*.57+detail*.32;
          vec3 n=normalize(vec3(gradient.x,1.,gradient.y));
          vec3 reflected=reflect(-ray,n);
          float fresnel=pow(1.-clamp(dot(n,ray),0.,1.),4.);
          vec3 deep=vec3(.025,.081,.087)*(.12+.88*light);
          vec3 sky=fogColor*(.70+.29*smoothstep(-.16,.41,reflected.y));
          vec3 col=mix(deep,sky,.12+.71*fresnel);
          vec3 sun=normalize(vec3(.69,.31,-.67));
          col+=pow(max(0.,dot(reflected,sun)),148.)*light*vec3(.65,.57,.45);
          gl_FragColor=vec4(mix(col,fogColor,1.-exp(-density*d*density*d)),1.);
          #include <colorspace_fragment>
        }`,
    })
    this.sea = new T.Mesh(new T.PlaneGeometry(2550, 2550), water)
    this.sea.rotation.x = -Math.PI * 0.5
    this.sea.renderOrder = 3
    scene.add(this.sea)
    // Distant coastline beyond the playable island.
    const rng = random(2733)
    for (let n = 0; n < 3; n++) {
      const positions: number[] = [],
        indices: number[] = [],
        shades: number[] = []
      const steps = 1270
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const x = Math.sin(a),
          z = Math.cos(a),
          r = 475 + 82 * n
        const top =
          5 +
          23 * n +
          58 * noise(x * 5 + n, z * 5) +
          14 * noise(x * 12, z * 12) +
          9 * noise(x * 44, z * 44) +
          rng() * 2.2
        const sx = 21 * noise(x * 8, z * 8) + 15 * n
        for (let l = 0; l <= 4; l++) {
          const t = l / 4
          const k = r - (1 - t) * sx
          const y =
            l === 0 ? -90 : (top * (t - 0.12) + noise(x * 52 + t, z * 52) * 6) * (l === 4 ? 1.07 : 1)
          positions.push(x * k, y, z * k)
          const light = 0.982 - (0.31 - n * 0.08) * Math.pow(t, 1.7) + 0.035 * noise(z * 47, x * 47)
          shades.push(light * 0.92, light, light * 1.03)
          const u = i * 5 + l
          if (i > 0 && l > 0) indices.push(u - 6, u - 5, u, u - 6, u, u - 1)
        }
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
      g.setIndex(indices)
      const mesh = new T.Mesh(
        g,
        new T.MeshBasicMaterial({
          side: T.DoubleSide,
          fog: false,
          depthWrite: false,
          vertexColors: true,
        }),
      )
      mesh.renderOrder = 5 - n * 0.1
      scene.add(mesh)
      this.mountains.push(mesh)
    }
  }
  update(
    camera: T.Camera,
    fog: T.FogExp2,
    time: number,
    day: number,
    rain: number,
    far: number,
    lean = false,
  ) {
    const pos = camera.position
    for (const tile of this.tiles) {
      const d = (pos.x - tile.x) ** 2 + (pos.z - tile.z) ** 2
      tile.mesh.visible = d < (far + 64) ** 2
      tile.mesh.material = lean ? this.simple : this.ground
      tile.mesh.geometry = d < (lean ? 92 : 170) ** 2 ? tile.high : tile.low
    }
    this.sky.position.copy(pos)
    this.mountains.forEach((mount, i) => {
      mount.position.set(pos.x * 0.82, 0, pos.z * 0.82)
      const mat = mount.material as T.MeshBasicMaterial
      mat.color.copy(fog.color).multiplyScalar(0.98 + 0.03 * i)
    })
    const s = this.sky.material.uniforms
    s.elapsed.value = time
    s.horizon.value.copy(fog.color)
    s.sunlight.value = day
    s.wet.value = rain
    const u = this.sea.material.uniforms
    u.time.value = time
    u.fogColor.value.copy(fog.color)
    u.density.value = fog.density
    u.light.value = day
  }
}
