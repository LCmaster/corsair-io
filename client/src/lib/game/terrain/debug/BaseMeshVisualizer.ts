import * as THREE from 'three';
import type { CanonicalCoastline, TriangulatedMesh2D } from '../core/types';

export interface BaseMeshVisualizerOptions {
	surfaceColor?: number;
	wireframeColor?: number;
	originalCoastlineColor?: number;
	resampledCoastlineColor?: number;
	showWireframe?: boolean;
	showCoastlines?: boolean;
	elevationOffset?: number;
}

/**
 * Three.js visualizer for Milestone 1: renders the triangulated 2D base surface,
 * wireframe overlay, and authoritative vs resampled coastline outlines.
 */
export class BaseMeshVisualizer {
	public readonly group: THREE.Group;
	private surfaceMesh: THREE.Mesh | null = null;
	private wireframeMesh: THREE.LineSegments | null = null;
	private originalCoastLine: THREE.LineLoop | null = null;
	private resampledCoastLine: THREE.LineLoop | null = null;

	constructor(
		mesh: TriangulatedMesh2D,
		coastline: CanonicalCoastline,
		options: BaseMeshVisualizerOptions = {}
	) {
		this.group = new THREE.Group();

		const surfaceColor = options.surfaceColor ?? 0x3d7042; // Lush grass green
		const wireframeColor = options.wireframeColor ?? 0x1a331d;
		const originalCoastColor = options.originalCoastlineColor ?? 0xff2222; // Red
		const resampledCoastColor = options.resampledCoastlineColor ?? 0x00e5ff; // Cyan
		const showWireframe = options.showWireframe ?? true;
		const showCoastlines = options.showCoastlines ?? true;
		const elevationOffset = options.elevationOffset ?? 0.2; // slightly above water plane

		// 1. Build non-indexed surface geometry for faceted flat shading
		const triangleCount = mesh.triangleCount;
		const positions: number[] = [];
		const colors: number[] = [];

		const colorFacetA = new THREE.Color(surfaceColor);
		const colorFacetB = new THREE.Color(surfaceColor).offsetHSL(0.02, 0.05, -0.05);

		for (let i = 0; i < triangleCount; i++) {
			const ia = mesh.indices[i * 3];
			const ib = mesh.indices[i * 3 + 1];
			const ic = mesh.indices[i * 3 + 2];

			const xa = mesh.positions[ia * 2];
			const za = mesh.positions[ia * 2 + 1];
			const xb = mesh.positions[ib * 2];
			const zb = mesh.positions[ib * 2 + 1];
			const xc = mesh.positions[ic * 2];
			const zc = mesh.positions[ic * 2 + 1];

			// In Three.js: sceneX = lx, sceneY = elevation, sceneZ = -lz
			positions.push(xa, elevationOffset, -za);
			positions.push(xb, elevationOffset, -zb);
			positions.push(xc, elevationOffset, -zc);

			// Subtle alternating facet color for visual diagnostic of triangulation quality
			const c = i % 2 === 0 ? colorFacetA : colorFacetB;
			colors.push(c.r, c.g, c.b);
			colors.push(c.r, c.g, c.b);
			colors.push(c.r, c.g, c.b);
		}

		const surfaceGeo = new THREE.BufferGeometry();
		surfaceGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		surfaceGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
		surfaceGeo.computeVertexNormals();

		const surfaceMat = new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.85,
			metalness: 0.1,
			flatShading: true,
			side: THREE.DoubleSide
		});

		this.surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
		this.surfaceMesh.receiveShadow = true;
		this.group.add(this.surfaceMesh);

		// 2. Wireframe Overlay
		if (showWireframe) {
			const wireGeo = new THREE.WireframeGeometry(surfaceGeo);
			const wireMat = new THREE.LineBasicMaterial({
				color: wireframeColor,
				transparent: true,
				opacity: 0.6
			});
			this.wireframeMesh = new THREE.LineSegments(wireGeo, wireMat);
			this.wireframeMesh.position.y += 0.02; // slight bias to prevent z-fighting
			this.group.add(this.wireframeMesh);
		}

		// 3. Coastline Outlines (Original = Red, Resampled = Cyan)
		if (showCoastlines) {
			// Original authoritative coastline
			const origPts: THREE.Vector3[] = [];
			for (let i = 0; i < coastline.originalPolygon.length; i++) {
				const [ox, oz] = coastline.originalPolygon[i];
				origPts.push(new THREE.Vector3(ox, elevationOffset + 0.1, -oz));
			}
			const origGeo = new THREE.BufferGeometry().setFromPoints(origPts);
			const origMat = new THREE.LineBasicMaterial({
				color: originalCoastColor,
				linewidth: 2
			});
			this.originalCoastLine = new THREE.LineLoop(origGeo, origMat);
			this.group.add(this.originalCoastLine);

			// Resampled boundary
			const resampPts: THREE.Vector3[] = [];
			for (let i = 0; i < coastline.resampledBoundary.length; i++) {
				const [rx, rz] = coastline.resampledBoundary[i];
				resampPts.push(new THREE.Vector3(rx, elevationOffset + 0.08, -rz));
			}
			const resampGeo = new THREE.BufferGeometry().setFromPoints(resampPts);
			const resampMat = new THREE.LineBasicMaterial({
				color: resampledCoastColor,
				linewidth: 1,
				transparent: true,
				opacity: 0.8
			});
			this.resampledCoastLine = new THREE.LineLoop(resampGeo, resampMat);
			this.group.add(this.resampledCoastLine);
		}
	}

	public setVisibility(opts: { surface?: boolean; wireframe?: boolean; coastlines?: boolean }): void {
		if (this.surfaceMesh && opts.surface !== undefined) {
			this.surfaceMesh.visible = opts.surface;
		}
		if (this.wireframeMesh && opts.wireframe !== undefined) {
			this.wireframeMesh.visible = opts.wireframe;
		}
		if (this.originalCoastLine && opts.coastlines !== undefined) {
			this.originalCoastLine.visible = opts.coastlines;
		}
		if (this.resampledCoastLine && opts.coastlines !== undefined) {
			this.resampledCoastLine.visible = opts.coastlines;
		}
	}

	public dispose(): void {
		this.group.traverse((obj) => {
			if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
				obj.geometry.dispose();
				if (Array.isArray(obj.material)) {
					obj.material.forEach((m) => m.dispose());
				} else {
					obj.material.dispose();
				}
			}
		});
	}
}
