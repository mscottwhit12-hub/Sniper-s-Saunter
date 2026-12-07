// Skeleton view (press X): Fur -> Skeleton inside see-through fur -> Skeleton only.
// The skeleton is the real cat skeleton ("Feline Skeleton Dec" by westerly, CC-BY-4.0), every bone riding rigidly on
// the same rig bone that drives the fur, so what you see is exactly what the walk does to the bones.
using UnityEngine;
using UnityEngine.Rendering;

namespace Sniper
{
    public class SkeletonView : MonoBehaviour
    {
        public SkinnedMeshRenderer fur, bones;
        public Material furMat, ghostMat;
        public int mode;   // 0 fur, 1 x-ray, 2 skeleton only
        public static readonly string[] Names = { "Fur", "X-ray", "Skeleton" };

        void Start() { Apply(); }
        public void Cycle() { mode = (mode + 1) % 3; Apply(); }
        public void Apply()
        {
            if (fur == null || bones == null) return;
            bones.enabled = mode != 0;
            fur.enabled = mode != 2;
            fur.sharedMaterial = mode == 1 && ghostMat != null ? ghostMat : furMat;
            fur.shadowCastingMode = mode == 1 ? ShadowCastingMode.Off : ShadowCastingMode.On;
        }
    }
}
