# Oracle Cloud sandbox deployment

Use a dedicated Ubuntu 24.04 ARM64 VM. The target is a single-host portfolio demonstration with simulated inventory and synthetic accounts. No provider keys are copied from Windows. The booking sandbox works independently of Gemini. Payments and live chat need separate configuration.

## Provisioning

1. Check the [current Always Free allowance](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) and existing usage in the home region. Choose an eligible VM.Standard.A1.Flex instance with 2 OCPUs, 12 GB RAM and a 50 GB boot volume only if those fit the remaining allowance. Stop for any estimated charge. Capacity is regional and idle free instances can be reclaimed.
2. Use a public subnet with an internet gateway, a public IPv4 address and an uploaded SSH **public** key. Restrict TCP 22 to the administrator's public IP (/32). Remove wider SSH rules on this dedicated network. Permit public TCP 80 and 443 for HTTPS validation and traffic. Keep all other application and data ports private.
3. Verify the VM's SSH host fingerprint through a trusted console channel before accepting the first connection. In PowerShell run `ssh.exe -i "$HOME\.ssh\travelplanner_oci" ubuntu@PUBLIC_IP` and exit after verifying the host. Use the same account to deploy. The script enforces known hosts.
4. From a reviewed, committed checkout run `.\scripts\publish-oci.ps1 -Address PUBLIC_IP`. To use your own domain, point its DNS A record at the address and add `-Domain travel.example.org`. Otherwise the script uses a third-party IP-based [sslip.io hostname](https://sslip.io/). That name changes if the IP changes. DNS filtering and certificate rate limits may affect availability.

## Release behavior

Only the committed deployment, service and frontend trees are archived. The script verifies the uploaded archive checksum and installs Docker packages on a fresh Ubuntu host. The app uses the same Compose project across releases. Secrets live under ~/travelplanner/state, outside the individual release directories. Do not deploy two releases concurrently.

Caddy receives public requests on 80 and 443 and handles automatic HTTPS. The gateway trusts the single proxy hop. No cloud load balancer is needed. The dashboard and Mailpit remain on loopback. Use `ssh -N -L 14011:127.0.0.1:14010 -i ~/.ssh/travelplanner_oci ubuntu@PUBLIC_IP` to access operations at http://127.0.0.1:14011.

For diagnostic commands on the host, change to ~/travelplanner/releases/COMMIT and run `sudo env TRAVEL_HOST=HOSTNAME docker compose --env-file .runtime/stack.env -f compose.yaml -f compose.oci.yaml ps`. If certificates fail, check DNS and firewall rules before retrying. Preserve the state directory, certificate volume and database backups. Follow the [recovery runbook](operations.md) before reverting migrations. Do not reuse the local database or enable live transactions.

For free-tier operation leave paid API credentials unset. Before inviting real users, review data retention, provider quotas, abuse controls and the single-host limitations in the runbook.
