import * as THREE from 'three';

const scene = new THREE.Scene();
scene.background = new THREE.Color('#101023');

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.z = 5;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);

const geometry = new THREE.TorusKnotGeometry(0.95, 0.25, 160, 24);
const material = new THREE.MeshNormalMaterial();
const knot = new THREE.Mesh(geometry, material);
scene.add(knot);

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}

let targetX = 0;
let targetY = 0;
addEventListener('pointermove', ({ clientX, clientY }) => {
  targetX = (clientY / innerHeight - 0.5) * 1.5;
  targetY = (clientX / innerWidth - 0.5) * 1.5;
});
addEventListener('pointerdown', () => {
  material.wireframe = !material.wireframe;
});
addEventListener('resize', resize);
resize();

renderer.setAnimationLoop((time) => {
  knot.rotation.x += (targetX - knot.rotation.x) * 0.05;
  knot.rotation.y += (targetY + Math.sin(time / 1900) * 0.4 - knot.rotation.y) * 0.05;
  renderer.render(scene, camera);
});
