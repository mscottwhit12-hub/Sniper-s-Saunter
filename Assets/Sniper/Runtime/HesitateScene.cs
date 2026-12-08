// Sniper's keyframed "hesitates to jump down" clip (tools/hesitate.py, from a 15 s reference video) and the box it
// stands on. The test scene plays it with the Animator and the physics layer off: every frame is the keyed pose.
using UnityEngine;

namespace Sniper
{
    [DisallowMultipleComponent]
    public class HesitateScene : MonoBehaviour
    {
        public AnimationClip clip;
        public float length = 15f;
        public float boxHeight = 0.203f, boxEdgeZ = 0.2f, boxLength = 0.55f, boxWidth = 0.34f;   // metres, cat root space

        /// Cardboard-coloured box under the cat: top at the cat's root, front edge just past its front toes.
        public GameObject BuildBox(Material mat, Vector3 catRoot)
        {
            var k = new MeshKit();
            float x0 = -boxWidth / 2, x1 = boxWidth / 2, y0 = -boxHeight, y1 = 0f, z0 = boxEdgeZ - boxLength, z1 = boxEdgeZ;
            var top = new Color(0.80f, 0.56f, 0.32f); var side = new Color(0.72f, 0.48f, 0.26f); var end = new Color(0.66f, 0.43f, 0.23f);
            k.Quad(new Vector3(x0, y1, z0), new Vector3(x0, y1, z1), new Vector3(x1, y1, z1), new Vector3(x1, y1, z0), top, Vector3.up);
            k.Quad(new Vector3(x0, y0, z1), new Vector3(x1, y0, z1), new Vector3(x1, y1, z1), new Vector3(x0, y1, z1), end, Vector3.forward);
            k.Quad(new Vector3(x1, y0, z0), new Vector3(x0, y0, z0), new Vector3(x0, y1, z0), new Vector3(x1, y1, z0), end, Vector3.back);
            k.Quad(new Vector3(x1, y0, z1), new Vector3(x1, y0, z0), new Vector3(x1, y1, z0), new Vector3(x1, y1, z1), side, Vector3.right);
            k.Quad(new Vector3(x0, y0, z0), new Vector3(x0, y0, z1), new Vector3(x0, y1, z1), new Vector3(x0, y1, z0), side, Vector3.left);
            // packing-tape stripe along the top
            float w = 0.025f, e = 0.0008f;
            k.Quad(new Vector3(-w, y1 + e, z0), new Vector3(-w, y1 + e, z1), new Vector3(w, y1 + e, z1), new Vector3(w, y1 + e, z0), new Color(0.86f, 0.70f, 0.48f), Vector3.up);
            var go = k.ToObject("Box", mat, null, true);
            go.transform.position = catRoot;
            var r = go.GetComponent<MeshRenderer>(); if (r != null) r.receiveShadows = true;
            return go;
        }
    }
}
