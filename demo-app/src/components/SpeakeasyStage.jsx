import React, { useCallback, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping } from 'three';
import { SpeakeasySceneR3F } from './SpeakeasySceneR3F.jsx';

const camera = { position: [0, 0.96, 1.68], fov: 45, near: 0.08, far: 32 };
const gl = {
  antialias: window.devicePixelRatio < 1.5,
  powerPreference: 'high-performance',
  alpha: false,
  toneMapping: ACESFilmicToneMapping,
  toneMappingExposure: 0.98,
};

export default function SpeakeasyStage({ ready, isHovering, ...sceneProps }) {
  const [render, setRender] = useState({ dpr: 1, lightweight: false });
  const applyQuality = useCallback((dpr, lightweight) => {
    setRender((previous) => previous.dpr === dpr && previous.lightweight === lightweight
      ? previous
      : { dpr, lightweight });
  }, []);
  return (
    <Canvas id="stage-canvas" className={`${isHovering ? 'is-hovering' : ''}${render.lightweight ? ' is-lightweight' : ''}`}
      frameloop={ready ? 'always' : 'never'} shadows={!render.lightweight} dpr={render.dpr} camera={camera} gl={gl}>
      <SpeakeasySceneR3F {...sceneProps} onQualityChange={applyQuality} />
    </Canvas>
  );
}
