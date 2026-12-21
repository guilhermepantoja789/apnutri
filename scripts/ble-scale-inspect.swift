#!/usr/bin/env swift
import Foundation
import CoreBluetooth

// Zero-dependency macOS CoreBluetooth inspector for B-Max BM-A15 / Yoda1 / OKOK / QN BLE scales.
// Usage:
//   swift scripts/ble-scale-inspect.swift [--all] [--duration 20] [--probe-gatt]

struct Options {
    var showAll = false
    var durationSeconds: Double = 20
    var probeGatt = false
    var filterSubstring: String? = nil
}

func parseArgs() -> Options {
    var opts = Options()
    let args = CommandLine.arguments.dropFirst()
    var it = args.makeIterator()
    while let arg = it.next() {
        switch arg {
        case "--all":
            opts.showAll = true
        case "--probe-gatt":
            opts.probeGatt = true
        case "--duration":
            if let v = it.next(), let d = Double(v), d > 0 {
                opts.durationSeconds = d
            }
        case "--filter":
            opts.filterSubstring = it.next()
        default:
            break
        }
    }
    return opts
}

func hexString(_ data: Data) -> String {
    data.map { String(format: "%02X", $0) }.joined(separator: " ")
}

func timestamp() -> String {
    let df = DateFormatter()
    df.dateFormat = "HH:mm:ss.SSS"
    return df.string(from: Date())
}

func log(_ msg: String) {
    print("[\(timestamp())] \(msg)")
    fflush(stdout)
}

func isLikelyScaleName(_ name: String) -> Bool {
    let lower = name.lowercased()
    let needles = [
        "yoda", "okok", "b-max", "bmax", "bm-", "bm_", "chipsea", "qn",
        "scale", "health", "electronic", "body", "swan", "if_b7", "mibfs",
        "miscale", "adv", "vscale", "yunmai", "senssun", "a15", "cs"
    ]
    return needles.contains { lower.contains($0) }
}

final class ScaleInspector: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let opts: Options
    private var central: CBCentralManager!
    private var lastSignatureByPeer: [UUID: String] = [:]
    private var packetCountByPeer: [UUID: Int] = [:]
    private var matchedPeripheral: CBPeripheral?
    private var matchedName: String = ""
    private var gattProbed = false
    private var gattDone = false

    init(opts: Options) {
        self.opts = opts
        super.init()
        self.central = CBCentralManager(delegate: self, queue: nil)
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            log("Bluetooth poweredOn — scanning for \(Int(opts.durationSeconds))s (showAll=\(opts.showAll), probeGatt=\(opts.probeGatt))...")
            log("Suba descalço na balança agora para capturar os pacotes!")
            central.scanForPeripherals(
                withServices: nil,
                options: [CBCentralManagerScanOptionAllowDuplicatesKey: true]
            )
            DispatchQueue.main.asyncAfter(deadline: .now() + opts.durationSeconds) { [weak self] in
                self?.finishScanPhase()
            }
        case .unauthorized:
            log("ERRO: Bluetooth não autorizado para este terminal. Habilite em Ajustes do Sistema → Privacidade e Segurança → Bluetooth.")
            exit(2)
        case .poweredOff:
            log("ERRO: Bluetooth desligado no Mac. Ative o Bluetooth e tente novamente.")
            exit(3)
        case .unsupported:
            log("ERRO: Hardware BLE não suportado.")
            exit(4)
        default:
            log("Bluetooth state: \(central.state.rawValue)")
        }
    }

    func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let localName = (advertisementData[CBAdvertisementDataLocalNameKey] as? String)
            ?? peripheral.name
            ?? ""
        let mfgData = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data
        let serviceUUIDs = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []
        let serviceData = (advertisementData[CBAdvertisementDataServiceDataKey] as? [CBUUID: Data]) ?? [:]
        let isConnectable = (advertisementData[CBAdvertisementDataIsConnectable] as? NSNumber)?.boolValue

        let matchesFilter: Bool
        if let f = opts.filterSubstring, !f.isEmpty {
            matchesFilter = localName.lowercased().contains(f.lowercased())
        } else if opts.showAll {
            matchesFilter = true
        } else {
            let hasScaleSvc = serviceUUIDs.contains { u in
                let s = u.uuidString.uppercased()
                return s == "FFB0" || s == "FFF0" || s == "FFE0" || s == "181D" || s == "181B" || s == "FFE5"
            }
            matchesFilter = isLikelyScaleName(localName) || hasScaleSvc
        }

        guard matchesFilter else { return }

        var mfgSummary = "none"
        if let d = mfgData, !d.isEmpty {
            let rawHex = hexString(d)
            if d.count >= 2 {
                let companyId = UInt16(d[0]) | (UInt16(d[1]) << 8)
                let payload = d.subdata(in: 2..<d.count)
                mfgSummary = String(format: "companyId=0x%04X payload(%dB)=[%@] raw(%dB)=[%@]",
                                    companyId, payload.count, hexString(payload), d.count, rawHex)
            } else {
                mfgSummary = "raw(\(d.count)B)=[\(rawHex)]"
            }
        }

        let svcUuidStr = serviceUUIDs.isEmpty ? "none" : serviceUUIDs.map { $0.uuidString }.joined(separator: ",")
        let svcDataStr = serviceData.isEmpty
            ? "none"
            : serviceData.map { "\($0.key.uuidString)=[\(hexString($0.value))]" }.joined(separator: "; ")

        let sig = "\(localName)|\(mfgSummary)|\(svcUuidStr)|\(svcDataStr)|\(String(describing: isConnectable))"
        let count = (packetCountByPeer[peripheral.identifier] ?? 0) + 1
        packetCountByPeer[peripheral.identifier] = count

        if lastSignatureByPeer[peripheral.identifier] != sig {
            lastSignatureByPeer[peripheral.identifier] = sig
            log("ADV #\(count) name=\"\(localName)\" id=\(peripheral.identifier.uuidString.prefix(8)) rssi=\(RSSI) connectable=\(isConnectable.map(String.init) ?? "?") svcUUIDs=[\(svcUuidStr)] svcData=[\(svcDataStr)] mfg={\(mfgSummary)}")
        }

        if matchedPeripheral == nil && isLikelyScaleName(localName) {
            matchedPeripheral = peripheral
            matchedName = localName
        }
    }

    private func finishScanPhase() {
        central.stopScan()
        log("Scan finalizado. Total de pacotes recebidos por dispositivo: \(packetCountByPeer.values.reduce(0, +)).")

        if opts.probeGatt, let target = matchedPeripheral, !gattProbed {
            gattProbed = true
            log("Iniciando probe GATT em \"\(matchedName)\" (timeout 10s)...")
            target.delegate = self
            central.connect(target, options: nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 10.0) { [weak self] in
                guard let self = self, !self.gattDone else { return }
                log("Probe GATT encerrado (timeout 10s).")
                self.central.cancelPeripheralConnection(target)
                exit(0)
            }
        } else {
            if opts.probeGatt && matchedPeripheral == nil {
                log("Nenhuma balança encontrada durante o scan para fazer probe GATT.")
            }
            exit(0)
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        log("GATT conectado a \"\(matchedName)\" — descobrindo todos os serviços...")
        peripheral.discoverServices(nil)
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        log("GATT falhou ao conectar em \"\(matchedName)\": \(error?.localizedDescription ?? "erro desconhecido")")
        gattDone = true
        exit(0)
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        log("GATT desconectado de \"\(matchedName)\" (\(error?.localizedDescription ?? "sem erro"))")
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error = error {
            log("Erro ao descobrir serviços: \(error.localizedDescription)")
            return
        }
        let services = peripheral.services ?? []
        log("Serviços GATT descobertos (\(services.count)):")
        for svc in services {
            log("  SERVICE \(svc.uuid.uuidString)")
            peripheral.discoverCharacteristics(nil, for: svc)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if let error = error {
            log("  Erro em características de \(service.uuid.uuidString): \(error.localizedDescription)")
            return
        }
        for ch in service.characteristics ?? [] {
            var props: [String] = []
            if ch.properties.contains(.read) { props.append("read") }
            if ch.properties.contains(.write) { props.append("write") }
            if ch.properties.contains(.writeWithoutResponse) { props.append("writeNoResp") }
            if ch.properties.contains(.notify) { props.append("notify") }
            if ch.properties.contains(.indicate) { props.append("indicate") }
            log("    CHAR \(ch.uuid.uuidString) [\(props.joined(separator: ", "))] (svc=\(service.uuid.uuidString))")
            if ch.properties.contains(.notify) || ch.properties.contains(.indicate) {
                peripheral.setNotifyValue(true, for: ch)
            }
            if ch.properties.contains(.read) {
                peripheral.readValue(for: ch)
            }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if let error = error {
            log("  GATT value error (\(characteristic.uuid.uuidString)): \(error.localizedDescription)")
            return
        }
        if let val = characteristic.value {
            let ascii = String(bytes: val, encoding: .utf8)?
                .replacingOccurrences(of: "\0", with: "")
                .trimmingCharacters(in: .controlCharacters)
            let asciiNote = (ascii != nil && !(ascii!.isEmpty) && ascii!.allSatisfy { $0.isASCII }) ? " ascii=\"\(ascii!)\"" : ""
            log("  GATT DATA char=\(characteristic.uuid.uuidString) (\(val.count)B)=[\(hexString(val))]\(asciiNote)")
        }
    }
}

let opts = parseArgs()
let inspector = ScaleInspector(opts: opts)
withExtendedLifetime(inspector) {
    RunLoop.main.run()
}
