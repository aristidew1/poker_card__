import React from 'react';
import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping } from 'three';
import { SpeakeasySceneR3F } from './SpeakeasySceneR3F.jsx';

const camera = { position: [0, 0.96, 1.68], fov: 45, near: 0.08, far: 32 };
const gl = {
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
  toneMapping: ACESFilmicToneMapping,
  toneMappingExposure: 0.98,
};

export default function SpeakeasyStage({ ready, isHovering, ...sceneProps }) {
  return (
    <Canvas id="stage-canvas" className={isHovering ? 'is-hovering' : ''}
      frameloop={ready ? 'always' : 'never'} shadows dpr={[1, 2]} camera={camera} gl={gl}>
      <SpeakeasySceneR3F {...sceneProps} />
    </Canvas>
  );
}
