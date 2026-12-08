import { useEffect, useRef } from "react";
import * as THREE from "three";
import { CATEGORIES, type Category, type WikiNode } from "./types";

const COLORS: Record<Category, number> = {
  ECONOMICS: 0xf3bd74,
  LAW: 0xf58b8b,
  "FORMAL SCIENCE": 0x9b9bff,
  "NATURAL SCIENCE": 0x74d9c2,
  "SYSTEM SCIENCE": 0x79b9ff,
  HUMANITIES: 0xf0a9ce,
  SOCIAL: 0xf5a678,
  CULTURAL: 0xc49bff,
  BEHAVIORAL: 0xade18d,
  ESOTERIC: 0xe7d28a,
  PHILOSOPHY: 0x9bd5ed,
};

const categoryVector = (index: number) => {
  const y = 1 - (index / (CATEGORIES.length - 1)) * 2;
  const radius = Math.sqrt(1 - y * y);
  const angle = Math.PI * (3 - Math.sqrt(5)) * index;
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
};

function makeLabel(text: string, color: number, scale = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const context = canvas.getContext("2d")!;
  context.font = "600 27px Inter, Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
  context.shadowColor = context.fillStyle;
  context.shadowBlur = 12;
  context.fillText(text, 256, 48, 500);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.7 * scale, 0.32 * scale, 1);
  return sprite;
}

interface GraphSphereProps {
  nodes: WikiNode[];
  activeId: string | null;
  pathIds: Set<string>;
  onSelect: (id: string) => void;
}

export default function GraphSphere({ nodes, activeId, pathIds, onSelect }: GraphSphereProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      host.dataset.unavailable = "true";
      return;
    }

    host.dataset.unavailable = "false";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, host.clientWidth / host.clientHeight, 0.1, 100);
    camera.position.set(0, 0, 8.5);
    const orbit = new THREE.Group();
    scene.add(orbit);
    scene.add(new THREE.AmbientLight(0xb7d4ff, 1.6));
    const light = new THREE.PointLight(0x6ba8ff, 36, 20);
    light.position.set(-3, 4, 6);
    scene.add(light);

    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(2.42, 48, 36),
      new THREE.MeshBasicMaterial({ color: 0x4583c5, wireframe: true, transparent: true, opacity: 0.13 }),
    );
    orbit.add(shell);

    const anchors = new Map<Category, THREE.Vector3>();
    CATEGORIES.forEach((category, index) => {
      const direction = categoryVector(index);
      anchors.set(category, direction);
      const point = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 12, 12),
        new THREE.MeshBasicMaterial({ color: COLORS[category] }),
      );
      point.position.copy(direction.clone().multiplyScalar(2.45));
      orbit.add(point);
      const label = makeLabel(category, COLORS[category], 0.72);
      label.position.copy(direction.clone().multiplyScalar(2.8));
      orbit.add(label);
    });

    const positions = new Map<string, THREE.Vector3>();
    const categoryCounts = new Map<Category, number>();
    nodes.forEach((node) => {
      const anchor = (anchors.get(node.primary_category) || new THREE.Vector3(1, 0, 0)).clone();
      const index = categoryCounts.get(node.primary_category) || 0;
      categoryCounts.set(node.primary_category, index + 1);
      const tangent = new THREE.Vector3(0, 1, 0).cross(anchor);
      if (tangent.lengthSq() < 0.01) tangent.set(1, 0, 0);
      tangent.normalize();
      const bitangent = anchor.clone().cross(tangent).normalize();
      const angle = index * 2.399;
      const radius = 0.12 + Math.sqrt(index) * 0.19;
      const pointPosition = anchor
        .multiplyScalar(2.48)
        .add(tangent.multiplyScalar(Math.cos(angle) * radius))
        .add(bitangent.multiplyScalar(Math.sin(angle) * radius));
      positions.set(node.node_id, pointPosition);
      const color = COLORS[node.primary_category];
      const isActive = node.node_id === activeId;
      const inPath = pathIds.has(node.node_id);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(isActive ? 0.105 : 0.075, 18, 18),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isActive ? 1.7 : inPath ? 0.75 : 0.35,
          roughness: 0.25,
        }),
      );
      mesh.position.copy(pointPosition);
      mesh.userData.nodeId = node.node_id;
      mesh.userData.isNode = true;
      orbit.add(mesh);
      const label = makeLabel(node.node_title, color, isActive ? 0.86 : 0.68);
      label.position.copy(pointPosition.clone().add(new THREE.Vector3(0, 0.16, 0)));
      orbit.add(label);
    });

    nodes.forEach((node) => {
      const destination = positions.get(node.node_id);
      if (!destination) return;
      node.parent_nodes.forEach((parentId) => {
        const origin = positions.get(parentId);
        if (!origin) return;
        const activeEdge = pathIds.has(node.node_id) && pathIds.has(parentId);
        const material = new THREE.LineBasicMaterial({
          color: activeEdge ? 0x92d8ff : 0x52728f,
          transparent: true,
          opacity: activeEdge ? 0.83 : 0.28,
        });
        orbit.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin, destination]), material));
      });
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = event.clientX;
      lastY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      orbit.rotation.y += dx * 0.006;
      orbit.rotation.x = Math.max(-1.3, Math.min(1.3, orbit.rotation.x + dy * 0.006));
      lastX = event.clientX;
      lastY = event.clientY;
    };
    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      if (moved) return;
      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(orbit.children, false).find((item) => item.object.userData.isNode);
      const id = hit?.object.userData.nodeId;
      if (typeof id === "string") selectRef.current(id);
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      camera.position.z = Math.max(5, Math.min(12, camera.position.z + event.deltaY * 0.006));
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    const resize = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    });
    resize.observe(host);
    let frame = 0;
    const render = () => {
      frame = requestAnimationFrame(render);
      if (!dragging) orbit.rotation.y += 0.00055;
      renderer.render(scene, camera);
    };
    render();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
          object.geometry?.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => {
            if ("map" in material && material.map) material.map.dispose();
            material.dispose();
          });
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [nodes, activeId, pathIds]);

  return (
    <div className="sphere-host" ref={hostRef} aria-label="Interactive three-dimensional knowledge graph">
      <div className="sphere-fallback">WebGL is unavailable in this browser.</div>
      <span className="sphere-hint">DRAG TO ORBIT · SCROLL TO ZOOM</span>
    </div>
  );
}
