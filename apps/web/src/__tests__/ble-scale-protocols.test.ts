import { describe, expect, it } from "vitest";
import {
  SCALE_OPTIONAL_MANUFACTURER_IDS,
  buildQnHandshakePackets,
  isBroadcastFirstScaleName,
  parseChipseaAcFrame,
  parseOkokCaFrame,
  parseOkokManufacturerData,
  parseQnScaleFrame,
  parseScaleGattNotification,
  parseSigBodyComposition,
  parseSigWeightMeasurement,
} from "../lib/ble-scale-protocols";

describe("BLE Scale Multi-Protocol Decoders (B-Max BM-A15 / OKOK / QN / SIG)", () => {
  it("decodes Bluetooth SIG Weight Scale 0x2A9D (SI kg with BMI and height)", () => {
    // Flags: 0x08 (SI, BMI + Height present)
    // Weight: 74.2 kg -> 74.2 / 0.005 = 14840 = 0x39F8 (LE: 0xF8, 0x39)
    // BMI: 23.4 -> 234 = 0x00EA (LE: 0xEA, 0x00)
    // Height: 178.0 cm -> 1780 = 0x06F4 (LE: 0xF4, 0x06)
    const bytes = new Uint8Array([0x08, 0xf8, 0x39, 0xea, 0x00, 0xf4, 0x06]);
    const frame = parseSigWeightMeasurement(bytes);
    expect(frame).not.toBeNull();
    expect(frame?.protocol).toBe("SIG_WEIGHT_SCALE");
    expect(frame?.weightKg).toBe(74.2);
    expect(frame?.bmi).toBe(23.4);
    expect(frame?.heightCm).toBe(178);
    expect(frame?.isStabilized).toBe(true);
  });

  it("decodes Bluetooth SIG Body Composition 0x2A9C (body fat, BMR kJ->kcal, muscle, FFM, water, impedance, weight)", () => {
    // Flags (LE): bits 3(BMR), 5(MuscleMass), 6(FFM), 8(Water), 9(Impedance), 10(Weight)
    // 0x0008 | 0x0020 | 0x0040 | 0x0100 | 0x0200 | 0x0400 = 0x0768 -> LE: 0x68, 0x07
    const buf = new ArrayBuffer(16);
    const dv = new DataView(buf);
    dv.setUint16(0, 0x0768, true); // flags
    dv.setUint16(2, 215, true); // bodyFatPct = 21.5%
    dv.setUint16(4, 6778, true); // BMR = 6778 kJ (~1620 kcal)
    dv.setUint16(6, 6400, true); // Muscle Mass = 32.0 kg (6400 * 0.005)
    dv.setUint16(8, 11600, true); // FFM = 58.0 kg (11600 * 0.005)
    dv.setUint16(10, 8500, true); // Body Water = 42.5 kg/L (8500 * 0.005)
    dv.setUint16(12, 5120, true); // Impedance = 512.0 Ohm (5120 * 0.1)
    dv.setUint16(14, 14800, true); // Weight = 74.0 kg (14800 * 0.005)

    const frame = parseSigBodyComposition(new Uint8Array(buf));
    expect(frame).not.toBeNull();
    expect(frame?.protocol).toBe("SIG_BODY_COMPOSITION");
    expect(frame?.bodyFatPct).toBe(21.5);
    expect(frame?.bmrDeviceKcal).toBe(1620);
    expect(frame?.skeletalMuscleKg).toBe(32);
    expect(frame?.leanMassKg).toBe(58);
    expect(frame?.totalBodyWaterL).toBe(42.5);
    expect(frame?.impedanceOhm).toBe(512);
    expect(frame?.weightKg).toBe(74);
  });

  it("ignores invalid 0xFFFF impedance marker in SIG 0x2A9C", () => {
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint16(0, 0x0600, true); // bits 9 (Impedance) + 10 (Weight)
    dv.setUint16(2, 0xffff, true); // invalid body fat
    dv.setUint16(4, 0xffff, true); // invalid impedance
    dv.setUint16(6, 13600, true); // 68.0 kg

    const frame = parseSigBodyComposition(new Uint8Array(buf));
    expect(frame?.weightKg).toBe(68);
    expect(frame?.impedanceOhm).toBeUndefined();
    expect(frame?.bodyFatPct).toBeUndefined();
  });

  it("decodes OKOK / Chipsea 0xCA v2.0 frame with locked weight and impedance", () => {
    // [0xCA, 0x20, 0x0C, prod(4B), prop(0x05 => locked, /100? decCode=2 => 0x04|0x01=0x05), status(0x01), seq(0x02),
    //  weight=7250 (72.50kg => 0x1C, 0x52), imp=5450 (545.0 Ohm => 0x15, 0x4A), cs]
    const bytes = new Uint8Array([
      0xca, 0x20, 0x0c, 0x00, 0x01, 0x02, 0x03, 0x05, 0x01, 0x02, 0x1c, 0x52, 0x15, 0x4a, 0x00,
    ]);
    const frame = parseOkokCaFrame(bytes);
    expect(frame).not.toBeNull();
    expect(frame?.protocol).toBe("OKOK_CHIPSEA_CA");
    expect(frame?.weightKg).toBe(72.5);
    expect(frame?.impedanceOhm).toBe(545);
    expect(frame?.isStabilized).toBe(true);
  });

  it("decodes OKOK passive BLE Manufacturer Data broadcast (Chipsea 0x00C0 and 0x20CA)", () => {
    // Company ID 0x00C0: attr=0x05 (locked, /100), weight=6430 (64.30 kg), imp=5820 (582.0 Ohm)
    const advBytes = new Uint8Array([0x05, 0x19, 0x1e, 0x16, 0xbc, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
    const frame1 = parseOkokManufacturerData(0x00c0, advBytes);
    expect(frame1?.protocol).toBe("OKOK_CHIPSEA_ADV");
    expect(frame1?.weightKg).toBe(64.3);
    expect(frame1?.impedanceOhm).toBe(582);
    expect(frame1?.isStabilized).toBe(true);

    // Company ID 0x20CA (0xCA header packed in companyId LE)
    const embedded = new Uint8Array([0x0c, 0x00, 0x01, 0x02, 0x03, 0x05, 0x01, 0x02, 0x1b, 0x58, 0x13, 0x88, 0x00]);
    const frame2 = parseOkokManufacturerData(0x20ca, embedded);
    expect(frame2?.protocol).toBe("OKOK_CHIPSEA_ADV");
    expect(frame2?.weightKg).toBe(70);
    expect(frame2?.impedanceOhm).toBe(500);
  });

  it("decodes real captured B-Max BM-A15 (Yoda1) 0xXXC0 13-byte broadcast frames and ignores 0x1388 placeholder", () => {
    // Empty idle broadcasts captured from real Yoda1 (companyId 0x04C0, flags 0x24 / 0x30 / 0x38)
    for (const idleFlag of [0x24, 0x30, 0x38]) {
      const idleBytes = new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, idleFlag, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
      expect(parseOkokManufacturerData(0x04c0, idleBytes)).toBeNull();
    }

    // Real stabilized capture from Yoda1: 13.70 kg (0x055A = 1370 / 100), placeholder impedance 0x1388 (5000), flags 0x25
    const realCapture = new Uint8Array([0x05, 0x5a, 0x13, 0x88, 0x00, 0x00, 0x25, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const realFrame = parseOkokManufacturerData(0x04c0, realCapture);
    expect(realFrame).not.toBeNull();
    expect(realFrame?.protocol).toBe("OKOK_CHIPSEA_ADV");
    expect(realFrame?.weightKg).toBe(13.7);
    expect(realFrame?.isStabilized).toBe(true);
    expect(realFrame?.unit).toBe("kg");
    // Must NOT fabricate 500 Ohm BIA from Yoda1's constant 0x1388 placeholder
    expect(realFrame?.impedanceOhm).toBeUndefined();

    // Real barefoot capture from Yoda1 (next sequence 0x06C0): 100.50 kg (0x2742 = 10050 / 100), constant 0x1388
    const realBarefoot = new Uint8Array([0x27, 0x42, 0x13, 0x88, 0x00, 0x00, 0x25, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const barefootFrame = parseOkokManufacturerData(0x06c0, realBarefoot);
    expect(barefootFrame?.weightKg).toBe(100.5);
    expect(barefootFrame?.isStabilized).toBe(true);
    expect(barefootFrame?.impedanceOhm).toBeUndefined();

    // Unstable weighing frame (flags 0x24 => bit 0 = 0): 74.20 kg (0x1CFC)
    const unstable = new Uint8Array([0x1c, 0xfc, 0x00, 0x00, 0x00, 0x00, 0x24, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const unstableFrame = parseOkokManufacturerData(0x05c0, unstable);
    expect(unstableFrame?.weightKg).toBe(74.2);
    expect(unstableFrame?.isStabilized).toBe(false);

    // Stabilized Yoda1 frame with genuine non-placeholder impedance (0x1450 = 5200 -> 520.0 Ohm)
    const withRealImp = new Uint8Array([0x1c, 0xfc, 0x14, 0x50, 0x00, 0x00, 0x25, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const impFrame = parseOkokManufacturerData(0x0ac0, withRealImp);
    expect(impFrame?.weightKg).toBe(74.2);
    expect(impFrame?.impedanceOhm).toBe(520);
    expect(impFrame?.isStabilized).toBe(true);

    // Broadcast-first detection & manufacturer ID allowlist coverage
    expect(isBroadcastFirstScaleName("Yoda1")).toBe(true);
    expect(isBroadcastFirstScaleName("Yoda0")).toBe(true);
    expect(isBroadcastFirstScaleName("QN-Scale")).toBe(false);
    expect(SCALE_OPTIONAL_MANUFACTURER_IDS).toContain(0x00c0);
    expect(SCALE_OPTIONAL_MANUFACTURER_IDS).toContain(0x04c0);
    expect(SCALE_OPTIONAL_MANUFACTURER_IDS).toContain(0xffc0);
  });

  it("decodes Chipsea 0xAC 20-byte GATT weight (0xD5) and impedance (0xD6) frames", () => {
    const weightPkt = new Uint8Array(20);
    weightPkt[0] = 0xac;
    weightPkt[2] = 0x01; // stabilized
    // 81.40 kg -> 8140 = 0x1FCC (LE: 0xCC, 0x1F)
    weightPkt[4] = 0xcc;
    weightPkt[5] = 0x1f;
    weightPkt[18] = 0xd5;
    const wFrame = parseChipseaAcFrame(weightPkt);
    expect(wFrame?.protocol).toBe("CHIPSEA_AC_GATT");
    expect(wFrame?.weightKg).toBe(81.4);
    expect(wFrame?.isStabilized).toBe(true);

    const impPkt = new Uint8Array(20);
    impPkt[0] = 0xac;
    // 495 Ohm = 0x01EF (LE: 0xEF, 0x01)
    impPkt[4] = 0xef;
    impPkt[5] = 0x01;
    impPkt[18] = 0xd6;
    const iFrame = parseChipseaAcFrame(impPkt);
    expect(iFrame?.protocol).toBe("CHIPSEA_AC_GATT");
    expect(iFrame?.impedanceOhm).toBe(495);
  });

  it("decodes Qingniu / Fitdays 0x12 info and 0x10 weight+resistance frames and builds valid handshake", () => {
    const infoBytes = new Uint8Array([0x12, 0x0b, 0x15, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01]);
    const info = parseQnScaleFrame(infoBytes);
    expect(info?.qnScaleDivisor).toBe(100);

    // 68.75 kg -> 6875 = 0x1ADB; stabilized = 0x01; r1 = 520 (0x0208)
    const measBytes = new Uint8Array([0x10, 0x0b, 0x15, 0x1a, 0xdb, 0x01, 0x02, 0x08, 0x00, 0x00, 0x00]);
    const meas = parseQnScaleFrame(measBytes, info?.qnScaleDivisor);
    expect(meas?.protocol).toBe("QN_FITDAYS");
    expect(meas?.weightKg).toBe(68.75);
    expect(meas?.impedanceOhm).toBe(520);
    expect(meas?.isStabilized).toBe(true);

    const packets = buildQnHandshakePackets(new Date("2026-12-20T12:00:00Z"));
    expect(packets).toHaveLength(2);
    for (const pkt of packets) {
      expect(pkt).toHaveLength(9);
      const expectedCs = pkt.slice(0, 8).reduce((a, b) => (a + b) & 0xff, 0);
      expect(pkt[8]).toBe(expectedCs);
    }
  });

  it("auto-dispatches GATT notifications by characteristic UUID", () => {
    const okokBytes = new Uint8Array([
      0xca, 0x20, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x05, 0x01, 0x01, 0x18, 0x9c, 0x14, 0x50, 0x00,
    ]); // 6300 -> 63.00 kg, 5200 -> 520.0 Ohm
    const res = parseScaleGattNotification("0000ffb2-0000-1000-8000-00805f9b34fb", okokBytes);
    expect(res?.protocol).toBe("OKOK_CHIPSEA_CA");
    expect(res?.weightKg).toBe(63);
    expect(res?.impedanceOhm).toBe(520);
  });
});
