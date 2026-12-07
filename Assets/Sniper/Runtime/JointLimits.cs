// Joint linkages from tools/skeleton.py: per bone the joint type (hinge, ball, spine, slide, twist) and its range of
// motion as local Euler limits (deg, relative to the rest pose; x = flex/extend in the side plane, y = sideways,
// z = twist). Limb ranges are feline goniometry values converted for Sniper's rest pose. The pose editor clamps
// your edits to these, so a joint can't be pushed past what a cat's joint can do.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Sniper
{
    public class JointLimits : MonoBehaviour
    {
        [Serializable] public class Joint { public string bone, type; public Vector3 min, max; }
        public Joint[] joints = new Joint[0];
        Dictionary<string, Joint> map;

        public Joint Get(string bone)
        {
            if (map == null) { map = new Dictionary<string, Joint>(); foreach (var j in joints) map[j.bone] = j; }
            return map.TryGetValue(bone, out var r) ? r : null;
        }

        /// Euler (deg, -180..180) of a local rotation, taking the branch with the least sideways/twist so deep folds
        /// past 90 deg read as x rather than flipping y and z.
        public static Vector3 Euler(Quaternion q)
        {
            var e = q.eulerAngles; e = new Vector3(Mathf.DeltaAngle(0, e.x), Mathf.DeltaAngle(0, e.y), Mathf.DeltaAngle(0, e.z));
            var alt = new Vector3(Mathf.DeltaAngle(0, 180f - e.x), Mathf.DeltaAngle(0, e.y + 180f), Mathf.DeltaAngle(0, e.z + 180f));
            return Mathf.Abs(alt.y) + Mathf.Abs(alt.z) < Mathf.Abs(e.y) + Mathf.Abs(e.z) ? alt : e;
        }

        /// Clamp a local rotation into the joint's range. Returns true if it had to clamp.
        public bool Clamp(string bone, ref Quaternion local)
        {
            var j = Get(bone); if (j == null) return false;
            var e = Euler(local);
            var c = new Vector3(Mathf.Clamp(e.x, j.min.x, j.max.x), Mathf.Clamp(e.y, j.min.y, j.max.y), Mathf.Clamp(e.z, j.min.z, j.max.z));
            if ((c - e).sqrMagnitude < 1e-6f) return false;
            local = Quaternion.Euler(c); return true;
        }
    }
}
