import Foundation

let failures = runCoreSelfTests(verbose: true)
print(failures == 0 ? "ALL TESTS PASSED" : "FAILURES: \(failures)")
exit(failures == 0 ? 0 : 1)
