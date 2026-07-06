import s from "../styles/Scene.module.css";

/**
 * SceneImage (§6) — `[ image 텍스트 ]` 플레이스홀더.
 * 나중에 실제 이미지로 교체 가능하도록 image 를 키로 받는다. 이번엔 텍스트만.
 */
export function SceneImage({ image }: { image?: string }) {
  return (
    <div className={`${s.sceneImg} fade-in`}>
      <span>[ {image} ]</span>
    </div>
  );
}
