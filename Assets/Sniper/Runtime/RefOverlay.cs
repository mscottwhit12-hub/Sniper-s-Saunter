// Shows the front-on reference video (one atlas of frames) on a see-through quad in front of the Edit Walk camera,
// synced to the walk clip: in the editor it follows the Animation window's time line, in Play mode the Animator.
using UnityEngine;

namespace Sniper
{
    [ExecuteAlways]
    public class RefOverlay : MonoBehaviour
    {
        public Texture2D atlas;
        public int columns = 9, rows = 9, frameCount = 81;
        public float videoFps = 29.97f;
        [Tooltip("Length of one stride cycle in the reference video (s). Tweak until the paws line up.")]
        public float refCycleSeconds = 1.30f;
        [Tooltip("Shift the reference in time (s).")]
        public float offsetSeconds = 0f;
        [Tooltip("Length of Sniper's walk cycle (s), from walk.json.")]
        public float clipPeriod = 1.15f;
        [Range(0, 1)] public float opacity = 0.45f;
        public Animator source;

        /// Set by the editor tools from the Animation window's time line (-1 = unknown).
        public static float EditorTime = -1f;
        MaterialPropertyBlock mpb;

        void Update()
        {
            var r = GetComponent<Renderer>(); if (r == null || atlas == null) return;
            float t = 0f;
            if (Application.isPlaying && source != null)
            {
                var st = source.GetCurrentAnimatorStateInfo(0);
                t = st.normalizedTime * clipPeriod;
            }
            else if (EditorTime >= 0f) t = EditorTime;
            float seg = frameCount / videoFps;
            float loop = Mathf.Max(refCycleSeconds, Mathf.Floor(seg / refCycleSeconds) * refCycleSeconds);
            float rt = Mathf.Repeat(t / Mathf.Max(0.01f, clipPeriod) * refCycleSeconds + offsetSeconds, loop);
            int f = Mathf.Clamp((int)(rt * videoFps), 0, frameCount - 1);
            int col = f % columns, row = f / columns;
            if (mpb == null) mpb = new MaterialPropertyBlock();
            r.GetPropertyBlock(mpb);
            mpb.SetTexture("_MainTex", atlas);
            mpb.SetVector("_Rect", new Vector4((float)col / columns, 1f - (row + 1f) / rows, 1f / columns, 1f / rows));
            mpb.SetFloat("_Opacity", opacity);
            r.SetPropertyBlock(mpb);
        }
    }
}
