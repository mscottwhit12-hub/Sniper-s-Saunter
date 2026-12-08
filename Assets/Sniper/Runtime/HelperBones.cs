// Helper bones on the hip and shoulder joints (written into SniperMesh.bytes by tools/build_tripo_mesh.py): each is a
// child of the limb's parent, sits on the joint and turns `factor` (half) as far as the limb. Skin across the crease
// is weighted to it, so the hip and armpit keep their volume instead of pinching (mirror: sniperlib.with_helpers).
using UnityEngine;

namespace Sniper
{
    [DisallowMultipleComponent, DefaultExecutionOrder(200)]   // after the Animator, the pose editor and WalkPhysics
    public class HelperBones : MonoBehaviour
    {
        public Transform[] helpers, drivers;
        [Range(0, 1)] public float factor = 0.5f;
        void LateUpdate() { Apply(); }
        public void Apply()
        {
            if (helpers == null || drivers == null) return;
            for (int i = 0; i < helpers.Length && i < drivers.Length; i++)
                if (helpers[i] != null && drivers[i] != null)
                    helpers[i].localRotation = Quaternion.Slerp(Quaternion.identity, drivers[i].localRotation, factor);
        }
    }
}
