@{
    SchemaVersion = 1
    # Independent startup sources, NOT the observed Win32_Process path.
    ExecutablePath = 'C:\PostgreSQL\bin\postgres.exe'
    LaunchReference = '.expo-go-sandbox-b679e217/pg-start.ps1:9; pg-create.ps1:7,27; docs/orquestacion/MANIFIESTO_BD_AISLADA_EXPO_GO.md:27'
    # BLOCKED: no independently approved executable digest was found in those sources.
    # Never populate from the currently observed process/file as automatic enrollment.
    Sha256 = $null
    Sha256ApprovalReference = $null
    OwnerSid = 'S-1-5-21-871035131-2588789623-1886727440-1001'
    OwnerReference = 'restore_acl_2026-12-04T03-33-12-480Z_a5c18713-2464-415b-bff8-053287ed8439.jsonl:initial.receiptAcl.sid; pg-create.ps1:13-17 (sandbox custodian)'
}
