# Riverside · Chuyến đi của An

Open `/riverside` or choose **Riverside 3D** from the merchant homepage. From the repository root, use the normal project install, run `npm run contracts:generate` on a fresh checkout, then `npm run web:dev`.

**Bắt đầu hành trình** starts with illustrations. **3D** opens the same stop with live models. Drag horizontally or focus the canvas and use the left and right arrows. **Tranh** restores the illustration. The four markers on the map allow direct visits. **Chi tiết** shows the calculation. **Chơi lại** resets the choices.

The Vietnamese story uses the `student_group_trip_v1` fixture from the Riverside v3 design. It runs entirely in memory with integer VND and makes no requests to financial services. No seat is booked. The park contribution and the optional repair at the market feed the month-end projection at the bus stop.

## Assets

The three original WebP illustrations in `public/riverside` were generated for this tour. The desktop and portrait maps use different compositions. The diary is a two-by-two illustration sheet. An's visual reference was the existing customer portrait in `public/riverside-assets/portraits`.

The 3D renderer uses the existing Blender exports under `apps/web/public/ledger-game`. Keep these project assets with the route when sharing a checkout.

- `bank-world.glb` and `bank-avatar-merchant-lan.glb`
- `npcs/npc-avatar-an.glb` and `npcs/npc-avatar-friend-b.glb`
- `props/prop-travel-bus.glb`
- `audio/sfx-queue-chime.wav` for optional sound

The Three.js layer loads on demand. It uses the authored idle and gesture clips and adds camera movement, set dressing and display textures. Reduced motion fixes the camera at the destination and disables automatic movements. If WebGL or a required model is unavailable the tour stays playable in illustrated mode.

Run `npm run test -w apps/web -- src/app/riverside` for the focused story tests. For a browser check, choose half the contribution, add the repair cost, and confirm a 300.000 ₫ balance and a 200.000 ₫ shortfall. Return to the park and defer contributing. The projection should rise to 800.000 ₫ with the repair still included.

