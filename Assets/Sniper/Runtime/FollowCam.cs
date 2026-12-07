// Third-person follow camera: lazy damped follow, drag to orbit, wheel to zoom,
// drifts behind Sniper while moving (Stray-style), turntable mode for anatomy review.
using UnityEngine;

namespace Sniper
{
    public class FollowCam : MonoBehaviour
    {
        public CatMotor motor;
        public bool turntable;
        public float yaw = 200f, pitch = 16f, dist = 1.35f;
        public System.Func<Vector2, bool> overUI;
        Vector3 focus, focusVel;
        bool dragging; float idleDrag = 10f;

        void LateUpdate()
        {
            if (!motor || motor.rig == null) return;
            var target = motor.rig[B.Spine3].position + Vector3.up * 0.04f;
            if (focus == Vector3.zero) focus = target;
            focus = Vector3.SmoothDamp(focus, target, ref focusVel, turntable ? 0.25f : 0.18f, Mathf.Infinity, Time.unscaledDeltaTime);

            float dt = Time.unscaledDeltaTime;
            if ((InputShim.LeftDown || InputShim.RightDown) && (overUI == null || !overUI(InputShim.MousePos))) dragging = true;
            if (!InputShim.Orbiting) dragging = false;
            if (dragging)
            {
                var d = InputShim.MouseDelta;
                yaw += d.x * 0.25f; pitch = Mathf.Clamp(pitch - d.y * 0.2f, -5f, 75f); idleDrag = 0f;
            }
            else idleDrag += dt;
            if (overUI == null || !overUI(InputShim.MousePos))
                dist = Mathf.Clamp(dist * (1f - InputShim.Scroll * 0.1f), 0.45f, 6f);

            if (turntable) yaw += 18f * dt;
            else if (idleDrag > 2.5f && motor.speed > 0.2f && motor.state == CatMotor.State.Loco)
            {
                // drift behind the cat's heading
                var f = motor.rig[B.Spine3].rotation * Vector3.forward;
                float behind = Mathf.Atan2(f.x, f.z) * Mathf.Rad2Deg;
                yaw = Mathf.LerpAngle(yaw, behind, 1f - Mathf.Exp(-0.8f * dt * Mathf.Clamp01(motor.speed)));
            }
            var rot = Quaternion.Euler(pitch, yaw, 0);
            var pos = focus - rot * Vector3.forward * dist;
            float g = motor.world ? motor.world.HeightAt(pos) + 0.08f : 0.08f;
            if (pos.y < g) pos.y = g;
            transform.position = pos;
            transform.rotation = Quaternion.LookRotation(focus - pos, Vector3.up);
        }

        public Vector3 Flatten(Vector2 input)
        {
            var f = transform.forward; f.y = 0; f.Normalize();
            var r = transform.right; r.y = 0; r.Normalize();
            var v = f * input.y + r * input.x;
            return v.sqrMagnitude > 1f ? v.normalized : v;
        }
    }
}
